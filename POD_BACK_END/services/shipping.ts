// One order = one shipping company = one shipment. Staff assign the company and AWB once the order is paid (or is a
// COD order); checkout never creates a shipment. Moving the shipment along is updateShipmentStatus in fulfilment.ts.
// Three separate things: orders.paymentStatus, orders.derivedStatus (from the units) and shipments.status.
import { UniqueConstraintError, type Sequelize, type Transaction } from "sequelize";
import { pod } from "../models/pod";
import { HttpError, need } from "./platform";
import { MACHINES } from "./stateMachines";

// Units that no longer need shipping, and units that still can be.
const CLOSED = new Set(["cancelled", "refunded", "expired"]);
const SHIPPABLE = new Set(["confirmed", "in_production", "packed"]);
const BEFORE_DISPATCH = ["created", "ready_for_pickup"];
const FINISHED = ["delivered", "returned", "cancelled"];

/** Units bought in the order; exchange replacements travel in their own parcel. */
const saleUnits = (items: any[]) => items.filter((i) => !i.exchangeOfOrderItemId);
const openUnits = (items: any[]) => saleUnits(items).filter((i) => !CLOSED.has(i.status));

/** Why a shipping company cannot be assigned to this order; null when it can. */
const assignBlockedReason = (order: any, items: any[], shipment?: any): string | null => {
  if (shipment) return `This order already has a shipment (AWB ${shipment.awb})`;
  const open = openUnits(items);
  if (!open.length) {
    if (order.paymentStatus === "expired") return "This order expired without a payment";
    return items.some((i) => i.status === "refunded") ? "This order is cancelled and refunded" : "This order is cancelled";
  }
  if (!["paid", "cod"].includes(order.paymentStatus)) return "This order is not paid yet";
  if (!open.every((i) => SHIPPABLE.has(i.status))) return "This order cannot be shipped in its current status";
  return null;
};

/** The shipping status shown for an order. Before a shipment exists: pending_shipment, cancelled, or null (not payable or paid yet). */
const shippingStatusOf = (order: any, items: any[], shipment?: any): string | null => {
  if (shipment) return shipment.status;
  if (!assignBlockedReason(order, items)) return "pending_shipment";
  return openUnits(items).length || order.paymentStatus === "expired" ? null : "cancelled";
};

/** Statuses staff can choose next. Cancelled is missing on purpose: it follows from cancelling the order's items. */
const nextStatusesOf = (shipment: { direction: string; status: string }): string[] =>
  shipment.direction === "reverse"
    ? ["picked", "delivered"].filter((s) => s !== shipment.status)
    : (MACHINES.shipment[shipment.status] || []).filter((s) => s !== "cancelled");

const trackingUrlOf = (template?: string | null, awb?: string | null): string | null =>
  template && awb ? template.replaceAll("{awb}", encodeURIComponent(awb)) : null;

const trackingTemplateError = (template: unknown): string | null => {
  const text = String(template ?? "").trim();
  if (!text) return null;
  if (!/^https?:\/\//i.test(text) || !URL.canParse(text.replaceAll("{awb}", "TEST"))) return "Tracking link must be a full web address, starting with https://";
  return text.includes("{awb}") ? null : "Tracking link needs {awb} where the AWB number goes";
};

// ---- The details staff enter ----

interface ShipmentDetails {
  shippingCompanyId: number;
  awb: string;
  shippingCharge: number; // paise, what the company charges us (the customer's fee is orders.shippingFee)
  shipmentDate: string; // YYYY-MM-DD
  eta: string; // expected delivery date
}

const readable = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const showDate = (value?: string | null) => (value ? readable.format(new Date(value)) : "not set");

const isDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(+date) && date.toISOString().startsWith(value);
};

const readDetails = (input: any = {}): ShipmentDetails => {
  const shippingCompanyId = Number(input.shippingCompanyId);
  need(Number.isInteger(shippingCompanyId) && shippingCompanyId > 0, "Choose a shipping company");
  const awb = String(input.awb ?? "").trim();
  need(awb, "Enter the AWB number");
  need(/^[A-Za-z0-9-]{4,40}$/.test(awb), "AWB number must be 4 to 40 letters, numbers or dashes");
  const charge = input.shippingCharge;
  need(charge !== null && charge !== undefined && charge !== "" && Number.isSafeInteger(Number(charge)) && Number(charge) >= 0, "Enter the shipping charge");
  need(isDate(input.shipmentDate), "Enter the shipment date");
  need(isDate(input.expectedDeliveryDate), "Enter the expected delivery date");
  need(input.expectedDeliveryDate >= input.shipmentDate, "Expected delivery cannot be before the shipment date");
  return { shippingCompanyId, awb, shippingCharge: Number(charge), shipmentDate: input.shipmentDate, eta: input.expectedDeliveryDate };
};

// The row lock keeps the company from being switched off while it is being assigned.
const activeCompany = async (sequelize: Sequelize, id: number, transaction: Transaction) => {
  const company = await pod(sequelize).ShippingCompany.findOne({ where: { shippingCompanyId: id, isRemoved: false }, transaction, lock: transaction.LOCK.SHARE });
  need(company, "Shipping company not found", 404);
  need(company.isActive, `${company.name} is inactive. Choose another shipping company`);
  return company;
};

/** What the courier collects from the customer: COD orders only, for the units still in the order plus its fees. */
const codToCollect = (order: any, items: any[]): number =>
  order.paymentMethod === "cod" ? items.reduce((sum, i) => sum + Number(i.netPaid), 0) + Number(order.shippingFee) + Number(order.codFee) : 0;

// The unique indexes are the last guard if two requests ever get past the checks.
const explainDuplicate = (error: any): never => {
  if (!(error instanceof UniqueConstraintError)) throw error;
  const detail = `${error.parent?.message} ${Object.keys(error.fields || {})}`;
  throw new HttpError(409, detail.includes("one_sale_per_order") ? "This order already has a shipment" : "This AWB number is already used on another shipment");
};

/** Creates the order's only shipment, with its first tracking entry. */
const assignShipment = async (sequelize: Sequelize, orderId: number, input: any) => {
  const m = pod(sequelize);
  need(Number.isInteger(orderId) && orderId > 0, "Order not found", 404);
  const details = readDetails(input);
  return sequelize.transaction(async (transaction: Transaction) => {
    // Everything that ships or cancels an order locks its row first, so two requests run one after the other.
    const order = await m.Order.findByPk(orderId, { transaction, lock: transaction.LOCK.UPDATE });
    need(order, "Order not found", 404);
    const items = await m.OrderItem.findAll({ where: { orderId }, transaction });
    const existing = await m.Shipment.findOne({ where: { orderId, purpose: "sale" }, transaction });
    const blocked = assignBlockedReason(order, items, existing);
    need(!blocked, blocked, 409);
    const company = await activeCompany(sequelize, details.shippingCompanyId, transaction);
    const units = openUnits(items);
    const shipment = await m.Shipment.create({ orderId, direction: "forward", purpose: "sale", courier: company.name, status: "created", codAmount: codToCollect(order, units), ...details }, { transaction });
    await m.ShipmentItem.bulkCreate(units.map((i) => ({ shipmentId: shipment.shipmentId, orderItemId: i.orderItemId })), { transaction });
    await m.TrackingEvent.create({ shipmentId: shipment.shipmentId, status: "created", note: `${company.name}, AWB ${details.awb}` }, { transaction });
    return { shipment, company };
  }).catch(explainDuplicate);
};

/** Corrects the details. The company and AWB are fixed once the parcel has left. */
const updateShipmentDetails = async (sequelize: Sequelize, shipmentId: number, input: any = {}) => {
  const m = pod(sequelize);
  const found = await m.Shipment.findOne({ where: { shipmentId: Number(shipmentId) || 0, purpose: "sale" }, attributes: ["orderId"], raw: true });
  need(found, "Shipment not found", 404);
  return sequelize.transaction(async (transaction: Transaction) => {
    await m.Order.findByPk(found.orderId, { attributes: ["orderId"], transaction, lock: transaction.LOCK.UPDATE });
    const shipment = await m.Shipment.findByPk(shipmentId, { transaction, lock: transaction.LOCK.UPDATE });
    need(!FINISHED.includes(shipment.status), `The shipment is ${shipment.status}; its details can no longer change`, 409);
    const before = { shippingCompanyId: shipment.shippingCompanyId, awb: shipment.awb, shippingCharge: Number(shipment.shippingCharge), shipmentDate: shipment.shipmentDate, eta: shipment.eta };
    const details = readDetails({ ...before, expectedDeliveryDate: before.eta, ...input });
    const newCompany = details.shippingCompanyId !== before.shippingCompanyId;
    if (!BEFORE_DISPATCH.includes(shipment.status)) need(!newCompany && details.awb === before.awb, "The parcel has left: its shipping company and AWB can no longer change", 409);
    const courier = newCompany ? (await activeCompany(sequelize, details.shippingCompanyId, transaction)).name : shipment.courier;
    const changes = [
      newCompany && `Company: ${shipment.courier} to ${courier}`,
      details.awb !== before.awb && `AWB: ${before.awb} to ${details.awb}`,
      details.shipmentDate !== before.shipmentDate && `Shipment date: ${showDate(before.shipmentDate)} to ${showDate(details.shipmentDate)}`,
      details.eta !== before.eta && `Expected delivery: ${showDate(before.eta)} to ${showDate(details.eta)}`,
    ].filter(Boolean);
    await shipment.update({ ...details, courier }, { transaction });
    if (changes.length) await m.TrackingEvent.create({ shipmentId: shipment.shipmentId, status: shipment.status, note: changes.join("; ").slice(0, 300) }, { transaction });
    return { shipment, before, after: details };
  }).catch(explainDuplicate);
};

/** After units are cancelled: takes them off a shipment that has not left yet, and cancels it when none are left. */
const dropCancelledUnits = async (sequelize: Sequelize, order: any, transaction: Transaction) => {
  const m = pod(sequelize);
  const shipment = await m.Shipment.findOne({ where: { orderId: order.orderId, purpose: "sale", status: BEFORE_DISPATCH }, transaction, lock: transaction.LOCK.UPDATE });
  if (!shipment) return null;
  const items = await m.OrderItem.findAll({ where: { orderId: order.orderId }, transaction });
  const open = openUnits(items);
  if (!open.length) {
    await shipment.update({ status: "cancelled", codAmount: 0 }, { transaction });
    await m.TrackingEvent.create({ shipmentId: shipment.shipmentId, status: "cancelled", note: "All items of the order were cancelled" }, { transaction });
    return shipment;
  }
  const gone = items.filter((i) => CLOSED.has(i.status)).map((i) => i.orderItemId);
  if (gone.length) await m.ShipmentItem.destroy({ where: { shipmentId: shipment.shipmentId, orderItemId: gone }, transaction });
  await shipment.update({ codAmount: codToCollect(order, open) }, { transaction });
  return shipment;
};

export { assignShipment, updateShipmentDetails, dropCancelledUnits, assignBlockedReason, shippingStatusOf, nextStatusesOf, trackingUrlOf, trackingTemplateError, readDetails, codToCollect, CLOSED };
