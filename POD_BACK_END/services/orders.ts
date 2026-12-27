// Orders: quote, COD risk, per-unit order creation, payment, unit transitions, cancellation.
// Rules: doc 03 F-30..F-36, F-40, F-45; doc 05 §5.4, §5.4a; doc 04 §4.5, §4.5b.
import type { Place } from "./artwork";
import type { Settings } from "./platform";
import type { Sequelize, Transaction } from "sequelize";
import type { Actor } from "../types";
import crypto from "crypto";
import { Op } from "sequelize";
import { pod } from "../models/pod";
import { resolvePrice, evaluateCoupon, allocateDiscount, gstSplit, orderTotals, type CartUnit, type CouponResult } from "./money";
import { assertTransition, deriveOrderStatus } from "./stateMachines";
import { HttpError, need, getSettings, nextNumber } from "./platform";
import { paymentProvider, messageSender } from "./adapters";
import { createRefund } from "./fulfilment";
import { dropCancelledUnits } from "./shipping";

const FINAL_UNIT = new Set(["cancelled", "expired", "refunded", "exchanged", "completed", "return_rejected", "rto_received"]);

/** One unit of an order (a line of 3 is 3 units), priced. quote() adds the discount and tax fields. */
export interface PricedUnit extends CartUnit {
  lineGroupId: string;
  unitIndex: number;
  listingId: number;
  skuId: number;
  designTitleSnap: string;
  designSlugSnap: string;
  variantSnap: { productType: string; style: string; colour: string; size: string; skuCode: string };
  mrpSnapshot: number;
  productionCostSnapshot: number;
  hsn: string | null;
  gstRateBp: number;
  placementId: number | null;
  /** where the shopper put their own picture; saved as a placement when the order is made */
  place: (Place & { productStyleId: number; view: string }) | null;
  printSpecId: number | null;
  /** the artwork as it was when ordered, so changing the design later does not change this print */
  printFileKey: string | null;
  discountAllocated?: number;
  netPaid?: number;
  taxableValue?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
}

// Expands cart lines into priced units (one per quantity), with snapshots. Throws on bad or out-of-stock lines.
const priceUnits = async (sequelize: Sequelize, lines: OrderLine[], transaction?: Transaction) => {
  const m = pod(sequelize);
  need(Array.isArray(lines) && lines.length, "Add at least one item");
  const units: PricedUnit[] = [];
  for (const line of lines) {
    const qty = Number(line.qty || 1);
    need(Number.isInteger(qty) && qty >= 1 && qty <= 10, "Quantity must be 1 to 10 per line");
    const listing = await m.Listing.findOne({
      where: { listingId: line.listingId, isRemoved: false },
      include: [{ model: m.Design, as: "design", include: [{ model: m.Collection, as: "collections", attributes: ["collectionId"] }] }, { model: m.ProductType, as: "productType" }],
      transaction,
    });
    need(listing, `Listing ${line.listingId} not found`, 404);
    const own = listing.design.status === "custom" && !listing.design.isRemoved && line.own === listing.design.slug;
    need(listing.enabled && (listing.design.status === "published" || own), `${listing.design.title} is not on sale`);
    const sku = await m.Sku.findOne({ where: { skuId: line.skuId, isRemoved: false, isActive: true }, include: [{ model: m.ProductStyle, as: "style" }, { model: m.StyleColour, as: "colour" }], transaction });
    need(sku && sku.style.productTypeId === listing.productTypeId, `SKU ${line.skuId} does not belong to this listing's product`);
    // Only the sub types this listing sells; none chosen means all of them.
    const styleIds = typeof listing.productStyleIds === "string" ? JSON.parse(listing.productStyleIds) : listing.productStyleIds;
    need(!styleIds?.length || styleIds.map(Number).includes(sku.productStyleId), `${sku.style.name} is not offered for this design`);
    need(sku.stockStatus !== "out", `${sku.skuCode} is out of stock`);
    const allowedColours = await m.ListingColour.findAll({ where: { listingId: listing.listingId }, raw: true, transaction });
    need(!allowedColours.length || allowedColours.some((c) => c.styleColourId === sku.styleColourId), `${sku.colour.name} is not offered for this design`);
    const override = await m.ListingPrice.findOne({ where: { listingId: listing.listingId, productStyleId: sku.productStyleId }, raw: true, transaction });
    const { price, mrp } = resolvePrice({ override, style: sku.style, sku });
    const placement = await m.Placement.findOne({ where: { listingId: listing.listingId, productStyleId: sku.productStyleId, isCurrent: true }, order: [["view", "ASC"]], raw: true, transaction });
    const printSpec = await m.PrintSpec.findOne({ where: { productStyleId: sku.productStyleId, isCurrent: true }, raw: true, transaction });
    const views = own && line.place ? (await m.PrintArea.findAll({ where: { productStyleId: sku.productStyleId, isRemoved: false, isActive: true }, attributes: ["view"], raw: true, transaction })).map((a: any) => a.view) : [];
    const view = !views.includes("front") && views.includes("wrap") ? "wrap" : "front"; // the same side the store shows
    const artwork = listing.design.originalDesignAssetId ? await m.DesignAsset.findByPk(listing.design.originalDesignAssetId, { attributes: ["storageKey"], raw: true, transaction }) : null;
    const lineGroupId = crypto.randomUUID();
    for (let i = 0; i < qty; i++) {
      units.push({
        lineGroupId,
        unitIndex: i + 1,
        listingId: listing.listingId,
        skuId: sku.skuId,
        designId: listing.designId,
        productTypeId: listing.productTypeId,
        category: listing.productType.category,
        collectionIds: listing.design.collections.map((c: any) => c.collectionId),
        designTitleSnap: listing.design.title,
        designSlugSnap: listing.design.slug,
        variantSnap: { productType: listing.productType.name, style: sku.style.name, colour: sku.colour.name, size: sku.size, skuCode: sku.skuCode },
        unitPrice: price,
        mrpSnapshot: mrp,
        productionCostSnapshot: Number(sku.style.productionCost),
        hsn: listing.productType.hsn,
        gstRateBp: listing.productType.gstRateBp,
        placementId: placement?.placementId || null,
        place: own && line.place ? { ...line.place, productStyleId: sku.productStyleId, view } : null,
        printSpecId: printSpec?.printSpecId || null,
        printFileKey: artwork?.storageKey || null,
      });
    }
  }
  return units;
};

// F-33 COD + RTO risk rules. Returns { allowed, ruleHits }.
const codRisk = async (sequelize: Sequelize, { phone, pincode, amount, customer }: { phone: string; pincode: string; amount: number; customer?: any }, settings: Settings, transaction?: Transaction) => {
  const m = pod(sequelize);
  const hits = [];
  if (!settings.get("cod.enabled")) hits.push("cod_disabled");
  if (amount > Number(settings.get("cod.maxValue"))) hits.push("over_max_value");
  if (customer?.codBlocked) hits.push("phone_blocked_by_staff");
  const yearAgo = new Date(Date.now() - 365 * 86400000);
  const pastOrders = await m.Order.findAll({ where: { verifiedPhone: phone }, include: [{ model: m.OrderItem, as: "items", attributes: ["status"] }], transaction });
  const rtoOrders = pastOrders.filter((o) => o.items.some((i: any) => ["rto", "rto_received"].includes(i.status)));
  if (rtoOrders.filter((o) => o.placedAt >= yearAgo).length >= Number(settings.get("cod.phoneRtoLimit"))) hits.push("phone_rto_history");
  else if (rtoOrders.length) {
    const lastRto = Math.max(...rtoOrders.map((o) => +o.placedAt));
    const laterPrepaidDelivered = pastOrders.some((o) => o.paymentMethod === "online" && +o.placedAt > lastRto && o.items.some((i: any) => ["delivered", "completed"].includes(i.status)));
    if (!laterPrepaidDelivered) hits.push("phone_rto_without_later_prepaid");
  }
  const pin = await m.RtoStat.findOne({ where: { keyType: "pincode", key: pincode }, transaction });
  if (pin && pin.orders >= Number(settings.get("cod.pincodeMinOrders")) && pin.rateBp > Number(settings.get("cod.pincodeRtoRateBp"))) hits.push("pincode_rto_rate");
  const openCod = pastOrders.filter((o) => o.paymentMethod === "cod" && o.items.some((i: any) => !FINAL_UNIT.has(i.status) && !["delivered"].includes(i.status))).length;
  if (openCod >= Number(settings.get("cod.maxOpenOrders"))) hits.push("too_many_open_cod_orders");
  if (!pastOrders.length && amount > Number(settings.get("cod.firstOrderMax"))) hits.push("first_order_over_limit");
  return { allowed: hits.length === 0, ruleHits: hits };
};

// Prices a cart for a customer: units with discount + tax, totals, coupon result, COD decision.
/** own: the secret key of a shopper's own design (services/artwork.ts) */
export interface OrderLine { listingId: number; skuId: number; qty: number; own?: string | null; place?: Place | null }
export interface Address {
  name: string;
  line1: string;
  city: string;
  pincode: string;
  stateCode: string;
  phone: string;
  [field: string]: any;
}
interface QuoteInput {
  lines: OrderLine[];
  couponCode?: string | null;
  customer?: any;
  phone: string;
  address: Address;
  method: string;
}
const quote = async (sequelize: Sequelize, { lines, couponCode, customer, phone, address, method }: QuoteInput, transaction?: Transaction) => {
  const m = pod(sequelize);
  const settings = await getSettings(sequelize, transaction);
  const units = await priceUnits(sequelize, lines, transaction);
  const subtotal = units.reduce((sum, u) => sum + u.unitPrice, 0);
  let coupon = null;
  let couponResult: CouponResult = { ok: true, discount: 0, eligible: [], freeShipping: false };
  if (couponCode) {
    coupon = await m.Coupon.findOne({ where: { code: String(couponCode).trim(), isRemoved: false }, transaction, lock: transaction ? transaction.LOCK.UPDATE : undefined });
    const ctx = {
      customerOrderCount: customer ? await m.Order.count({ where: { customerId: customer.customerId, paymentStatus: { [Op.in]: ["paid", "cod"] } }, transaction }) : 0,
      customerRedemptions: coupon && customer ? await m.CouponRedemption.count({ where: { couponId: coupon.couponId, customerId: customer.customerId }, transaction }) : 0,
      globalRedemptions: coupon ? await m.CouponRedemption.count({ where: { couponId: coupon.couponId }, transaction }) : 0,
    };
    couponResult = evaluateCoupon(coupon, units, ctx);
    if (!couponResult.ok) throw new HttpError(400, couponResult.error || "Coupon is not valid");
  }
  const allocations = allocateDiscount(units, couponResult.eligible, couponResult.discount);
  const intraState = String(address.stateCode) === String(settings.get("tax.brandStateCode"));
  units.forEach((u, i) => {
    u.discountAllocated = allocations[i];
    const netPaid = u.unitPrice - allocations[i];
    Object.assign(u, { netPaid }, gstSplit(netPaid, u.gstRateBp, intraState));
  });
  const shippingRules = await m.ShippingRule.findAll({ where: { isActive: true, isRemoved: false }, attributes: ["minOrder", "maxOrder", "fee"], raw: true, transaction });
  const totals = orderTotals({ subtotal, discount: couponResult.discount, freeShipping: couponResult.freeShipping, method, settings: { shippingRules, shippingFlat: settings.shippingFlat, codFee: settings.codFee } });
  const cod = await codRisk(sequelize, { phone, pincode: address.pincode, amount: totals.subtotal - totals.discount + totals.shippingFee + settings.codFee, customer }, settings, transaction);
  return { units, totals, coupon, cod, settings, intraState };
};

const validateAddress = (address: Partial<Address> = {}) => {
  need(address.name && address.line1 && address.city, "Address needs a name, line 1 and city");
  need(/^\d{6}$/.test(String(address.pincode || "")), "Pincode must be 6 digits");
  need(/^\d{2}$/.test(String(address.stateCode || "")), "State code must be the 2-digit GST state code");
  need(/^\+?\d{10,15}$/.test(String(address.phone || "").replace(/\s/g, "")), "Address phone is not valid");
};

const normalisePhone = (phone: string) => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  throw new HttpError(400, "Enter a valid 10-digit Indian mobile number");
};

interface UnitActor { actorType: string; actorId?: number | null; reason?: string | null }

// Writes unit transitions + events, then refreshes the order's derived status.
const transitionUnits = async (sequelize: Sequelize, items: any, to: string, { actorType, actorId, reason }: UnitActor, transaction: Transaction) => {
  const m = pod(sequelize);
  for (const item of items) {
    assertTransition("unit", item.status, to);
    await m.OrderItemEvent.create({ orderItemId: item.orderItemId, fromStatus: item.status, toStatus: to, actorType, actorId: actorId || null, reason: reason || null }, { transaction });
    await item.update({ status: to }, { transaction });
  }
  const orderIds = [...new Set<number>(items.map((i: any) => i.orderId))];
  for (const orderId of orderIds) await refreshDerivedStatus(sequelize, orderId, transaction);
};

const refreshDerivedStatus = async (sequelize: Sequelize, orderId: number, transaction: Transaction) => {
  const m = pod(sequelize);
  const items = await m.OrderItem.findAll({ where: { orderId }, attributes: ["status"], raw: true, transaction });
  await m.Order.update({ derivedStatus: deriveOrderStatus(items.map((i) => i.status)) }, { where: { orderId }, transaction });
};

// Creates an order (idempotent by key). Online orders start pending_payment; COD orders start confirmed.
const createOrder = async (sequelize: Sequelize, input: any, actor: Actor) => {
  const m = pod(sequelize);
  const phone = normalisePhone(input.phone);
  validateAddress(input.address);
  const method = input.paymentMethod;
  need(["online", "cod"].includes(method), "Payment method must be online or cod");
  if (input.idempotencyKey) {
    const existing = await m.Order.findOne({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return { order: existing, replay: true };
  }
  return sequelize.transaction(async (transaction: Transaction) => {
    let [customer] = await m.Customer.findOrCreate({ where: { phone }, defaults: { phone, phoneVerifiedAt: new Date(), name: input.name || input.address.name, email: input.email || null }, transaction });
    need(customer.status !== "blocked", "This customer is blocked", 403);
    const q = await quote(sequelize, { lines: input.lines, couponCode: input.couponCode, customer, phone, address: input.address, method }, transaction);
    let decision = null;
    if (method === "cod") {
      const row = { phone, pincode: input.address.pincode, amount: q.totals.grandTotal, allowed: q.cod.allowed, ruleHits: q.cod.ruleHits };
      // A refused decision is written outside the transaction so the log survives the rollback.
      decision = await m.CodDecision.create(row, q.cod.allowed ? { transaction } : {});
      if (!q.cod.allowed) throw new HttpError(422, `COD is not available for this order (${q.cod.ruleHits.join(", ")}). Offer prepaid instead.`);
    }
    const { value } = await nextNumber(sequelize, "order", transaction);
    const year = new Date().getFullYear();
    const unitStatus = method === "cod" ? "confirmed" : "pending_payment";
    const order = await m.Order.create({
      number: `${q.settings.get("orders.prefix")}-${year}-${String(value).padStart(6, "0")}`,
      customerId: customer.customerId,
      verifiedPhone: phone,
      email: input.email || customer.email,
      shippingAddress: input.address,
      shipStateCode: String(input.address.stateCode),
      paymentMethod: method,
      paymentStatus: method === "cod" ? "cod" : "pending",
      derivedStatus: unitStatus,
      ...q.totals,
      couponId: q.coupon?.couponId || null,
      idempotencyKey: input.idempotencyKey || null,
      source: input.source || "admin",
    }, { transaction });
    if (decision) await decision.update({ orderId: order.orderId }, { transaction });
    // The position belongs to this order only, so it never becomes the listing's current placement.
    for (const u of q.units) {
      if (!u.place) continue;
      const first = q.units.find((o) => o.lineGroupId === u.lineGroupId)!;
      if (first !== u) { u.placementId = first.placementId; continue; }
      const { x, y, scale, productStyleId, view } = u.place;
      const where = { listingId: u.listingId, productStyleId, view };
      const last = await m.Placement.max<number, any>("version", { where, transaction });
      u.placementId = (await m.Placement.create({ ...where, x, y, scale, rotation: 0, version: (last || 0) + 1, isCurrent: false }, { transaction })).placementId;
    }
    const rows = await m.OrderItem.bulkCreate(q.units.map((u) => ({
      orderId: order.orderId, lineGroupId: u.lineGroupId, unitIndex: u.unitIndex, listingId: u.listingId, skuId: u.skuId,
      designTitleSnap: u.designTitleSnap, designSlugSnap: u.designSlugSnap, variantSnap: u.variantSnap, status: unitStatus,
      unitPrice: u.unitPrice, mrpSnapshot: u.mrpSnapshot, productionCostSnapshot: u.productionCostSnapshot,
      discountAllocated: u.discountAllocated, netPaid: u.netPaid, hsn: u.hsn, gstRateBp: u.gstRateBp,
      taxableValue: u.taxableValue, cgst: u.cgst, sgst: u.sgst, igst: u.igst, placementId: u.placementId, printSpecId: u.printSpecId, printFileKey: u.printFileKey,
    })), { transaction, returning: true });
    await m.OrderItemEvent.bulkCreate(rows.map((r) => ({ orderItemId: r.orderItemId, fromStatus: null, toStatus: unitStatus, actorType: actor.type, actorId: actor.id })), { transaction });
    if (method === "cod" && q.coupon) await m.CouponRedemption.create({ couponId: q.coupon.couponId, customerId: customer.customerId, orderId: order.orderId, discount: q.totals.discount }, { transaction });
    if (method === "online") {
      const gateway = await paymentProvider.createOrder({ amount: q.totals.grandTotal, orderId: order.orderId });
      await m.Payment.create({ orderId: order.orderId, gateway: paymentProvider.name, gatewayOrderId: gateway.gatewayOrderId, amount: q.totals.grandTotal, status: "created" }, { transaction });
    } else {
      await messageSender.send(m, { recipientType: "customer", recipientId: customer.customerId, channel: "sms", template: "order_placed", payload: { orderNumber: order.number } });
    }
    return { order, replay: false };
  });
};

// Payment captured (gateway webhook or staff marking a sandbox payment): units -> confirmed (doc 04 §4.7).
const confirmPayment = async (sequelize: Sequelize, orderId: number, { gatewayPaymentId, methodDetail, fee = 0 }: { gatewayPaymentId?: string; methodDetail?: string; fee?: number } = {}, actor: Actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const order = await m.Order.findByPk(orderId, { transaction, lock: transaction.LOCK.UPDATE });
    need(order, "Order not found", 404);
    need(order.paymentMethod === "online", "COD orders are not paid online");
    if (order.paymentStatus === "paid") return order; // idempotent
    need(["pending", "failed"].includes(order.paymentStatus), `Cannot capture payment on a ${order.paymentStatus} order`);
    const payment = await m.Payment.findOne({ where: { orderId }, order: [["paymentId", "DESC"]], transaction });
    need(payment && Number(payment.amount) === Number(order.grandTotal), "Payment amount does not match the order");
    await payment.update({ status: "captured", gatewayPaymentId: gatewayPaymentId || `pay_${crypto.randomBytes(7).toString("hex")}`, methodDetail: methodDetail || "upi", fee, capturedAt: new Date() }, { transaction });
    await order.update({ paymentStatus: "paid", paidAt: new Date() }, { transaction });
    const items = await m.OrderItem.findAll({ where: { orderId, status: "pending_payment" }, transaction });
    await transitionUnits(sequelize, items, "confirmed", { actorType: actor.type, actorId: actor.id, reason: "payment captured" }, transaction);
    if (order.couponId) await m.CouponRedemption.findOrCreate({ where: { couponId: order.couponId, orderId }, defaults: { customerId: order.customerId, discount: order.discount }, transaction });
    await messageSender.send(m, { recipientType: "customer", recipientId: order.customerId, channel: "sms", template: "order_placed", payload: { orderNumber: order.number } });
    return order;
  });
};

// Pending online orders older than 30 minutes -> expired (job: expire-pending-orders).
const expirePendingOrders = async (sequelize: Sequelize) => {
  const m = pod(sequelize);
  const cutoff = new Date(Date.now() - 30 * 60000);
  const orders = await m.Order.findAll({ where: { paymentStatus: "pending", placedAt: { [Op.lt]: cutoff } } });
  for (const order of orders) {
    await sequelize.transaction(async (transaction: Transaction) => {
      await order.update({ paymentStatus: "expired" }, { transaction });
      const items = await m.OrderItem.findAll({ where: { orderId: order.orderId, status: "pending_payment" }, transaction });
      await transitionUnits(sequelize, items, "expired", { actorType: "system", reason: "no payment in 30 minutes" }, transaction);
    });
  }
  return orders.length;
};

// Cancels units before dispatch (F-45). Customers: before production only; staff: until packed.
// Prepaid: refund each unit's net_paid; shipping too when every unit ends up cancelled. COD: nothing to refund.
const cancelUnits = async (sequelize: Sequelize, orderId: number, itemIds: number[], { actorType, actorId, reason }: UnitActor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const order = await m.Order.findByPk(orderId, { transaction, lock: transaction.LOCK.UPDATE });
    need(order, "Order not found", 404);
    const items = await m.OrderItem.findAll({ where: { orderId, orderItemId: itemIds }, transaction });
    need(items.length && items.length === itemIds.length, "Some items are not part of this order");
    const allowed = actorType === "customer" ? ["confirmed", "pending_payment"] : ["confirmed", "in_production", "packed", "pending_payment"];
    items.forEach((item) => need(allowed.includes(item.status), `Item ${item.orderItemId} is ${item.status} and cannot be cancelled${actorType === "customer" ? "; contact support" : ""}`));
    await m.PrintJob.update({ status: "packed", qcNotes: "cancelled" }, { where: { orderItemId: itemIds, status: ["queued", "printing"] }, transaction });
    await transitionUnits(sequelize, items, "cancelled", { actorType, actorId, reason }, transaction);
    const all = await m.OrderItem.findAll({ where: { orderId }, transaction });
    const everyCancelled = all.every((i) => ["cancelled", "expired", "refunded"].includes(i.status));
    let refund = null;
    if (order.paymentStatus === "paid") {
      const extra = everyCancelled ? Number(order.shippingFee) : 0;
      refund = await createRefund(sequelize, { order, items, extraAmount: extra, reason: "cancellation", actor: { type: actorType, id: actorId } }, transaction);
    }
    const shipment = await dropCancelledUnits(sequelize, order, transaction);
    return { cancelled: items.length, everyCancelled, refund, shipmentCancelled: shipment?.status === "cancelled" };
  });
};

export { priceUnits, codRisk, quote, createOrder, confirmPayment, expirePendingOrders, transitionUnits, refreshDerivedStatus, cancelUnits, normalisePhone, validateAddress, FINAL_UNIT };
