// Fulfilment, shipping, invoices, credit notes, refunds, returns & exchanges, stock-outs, RTO stats.
// Rules: doc 03 F-24, F-37, F-41..F-48; doc 05 §5.4a; doc 04 §4.5b, §4.6, §4.10; doc 10 §10.8, §10.11.
import type { PodModels } from "../models/pod";
import type { Sequelize, Transaction } from "sequelize";
import type { Actor } from "../types";
import { Op } from "sequelize";
import { pod } from "../models/pod";
import { gstSplit } from "./money";
import { MACHINES, assertTransition } from "./stateMachines";
import { trackingUrlOf } from "./shipping";
import { HttpError, need, getSettings, nextNumber, formatNumber } from "./platform";
import { paymentProvider, courierProvider, messageSender } from "./adapters";
import { encrypt } from "../utils/encryptionAndDecryption";

import * as orders from "./orders"; // orders.ts imports this file too: only use it inside functions

// confirmed -> in_production, one print job per unit (F-40, F-41).
const releaseToProduction = async (sequelize: Sequelize, itemIds: number[], actor: Actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const items = await m.OrderItem.findAll({ where: { orderItemId: itemIds, status: "confirmed" }, transaction });
    need(items.length, "No confirmed items to release");
    const blocked = items.filter((i) => i.flag === "stock_out");
    need(!blocked.length, `Items ${blocked.map((i) => i.orderItemId).join(", ")} use an out-of-stock blank`);
    const partner = await m.PrintPartner.findOne({ where: { isActive: true, isRemoved: false }, order: [["printPartnerId", "ASC"]], transaction });
    for (const item of items) {
      await m.PrintJob.create({ orderItemId: item.orderItemId, printPartnerId: partner?.printPartnerId || null, attempt: 1, status: "queued", printFileKey: item.printFileKey }, { transaction });
    }
    await orders.transitionUnits(sequelize, items, "in_production", { actorType: actor.type, actorId: actor.id, reason: "released to production" }, transaction);
    return items.length;
  });
};

// Print job status (fulfilment partner / ops). qc_fail creates a reprint job; packed moves the unit to packed.
const updatePrintJob = async (sequelize: Sequelize, jobId: any, to: string, { qcNotes, qcPhotoKey }: { qcNotes?: string; qcPhotoKey?: string } = {}, actor: Actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const job = await m.PrintJob.findByPk(jobId, { transaction, lock: transaction.LOCK.UPDATE });
    need(job, "Print job not found", 404);
    if (actor.printPartnerId) need(job.printPartnerId === actor.printPartnerId, "This job belongs to another partner", 403);
    assertTransition("printJob", job.status, to);
    const item = await m.OrderItem.findByPk(job.orderItemId, { transaction });
    need(item.status === "in_production", `Unit is ${item.status}, not in production`);
    await job.update({ status: to, qcNotes: qcNotes ?? job.qcNotes, qcPhotoKey: qcPhotoKey ?? job.qcPhotoKey, completedAt: ["qc_fail", "packed"].includes(to) ? new Date() : job.completedAt }, { transaction });
    let reprint = null;
    if (to === "qc_fail") {
      reprint = await m.PrintJob.create({ orderItemId: job.orderItemId, printPartnerId: job.printPartnerId, attempt: job.attempt + 1, status: "queued", printFileKey: job.printFileKey, reprintOfPrintJobId: job.printJobId }, { transaction });
      await m.OrderItemEvent.create({ orderItemId: item.orderItemId, fromStatus: item.status, toStatus: item.status, actorType: actor.type, actorId: actor.id, reason: `QC failed: reprint attempt ${reprint.attempt}` }, { transaction });
    }
    if (to === "packed") await orders.transitionUnits(sequelize, [item], "packed", { actorType: actor.type, actorId: actor.id, reason: "QC passed, packed" }, transaction);
    return { job, reprint };
  });
};

// Is the order packed? All of its units leave in one shipment, so packed units wait for the rest (cancel a unit to stop waiting).
const shipmentAdvice = async (sequelize: Sequelize, orderId: number) => {
  const items = await pod(sequelize).OrderItem.findAll({ where: { orderId }, attributes: ["orderItemId", "status"], raw: true });
  const packed = items.filter((i) => i.status === "packed");
  const pending = items.filter((i) => ["confirmed", "in_production"].includes(i.status));
  return {
    packedItemIds: packed.map((i) => i.orderItemId),
    pendingItemIds: pending.map((i) => i.orderItemId),
    advice: !packed.length ? "nothing_packed" : pending.length ? "wait_for_rest" : "ship_all",
  };
};

// GST invoice for the units leaving in a shipment (F-37, F-43, doc 05 §5.4a). The order's fees go on its first invoice.
const issueInvoice = async (sequelize: Sequelize, { order, items, shipment }: { order: any; items: any[]; shipment: any }, transaction: Transaction) => {
  const m = pod(sequelize);
  const orderId = order.orderId;
  const isExchange = shipment.purpose === "exchange";
  const settings = await getSettings(sequelize, transaction);
  const intraState = order.shipStateCode === String(settings.get("tax.brandStateCode"));
  const feesInvoiced = await m.Invoice.count({ where: { orderId, includesOrderFees: true }, transaction });
  const includesFees = !isExchange && !feesInvoiced && (Number(order.shippingFee) > 0 || Number(order.codFee) > 0);
  const lines: Record<string, any>[] = items.map((i) => ({
    orderItemId: i.orderItemId, lineType: "unit", description: `${i.designTitleSnap} ${i.variantSnap.productType} (${i.variantSnap.colour}, ${i.variantSnap.size})`,
    hsnSac: i.hsn, gstRateBp: i.gstRateBp, taxableValue: Number(i.taxableValue), cgst: Number(i.cgst), sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.netPaid),
  }));
  if (includesFees) {
    const feeRate = Number(settings.get("shipping.feeGstRateBp"));
    const feeLine = (lineType: any, description: any, amount: any) => ({ orderItemId: null, lineType, description, hsnSac: settings.get("shipping.feeSac"), gstRateBp: feeRate, ...gstSplit(amount, feeRate, intraState), total: amount });
    if (Number(order.shippingFee) > 0) lines.push(feeLine("shipping", "Shipping charges", Number(order.shippingFee)));
    if (Number(order.codFee) > 0) lines.push(feeLine("cod_fee", "Cash on delivery charges", Number(order.codFee)));
  }
  let referencesInvoiceId = null;
  if (isExchange) {
    const originalLine = await m.InvoiceLine.findOne({ where: { orderItemId: items[0].exchangeOfOrderItemId }, transaction });
    referencesInvoiceId = originalLine?.invoiceId || null;
  }
  const { fy, value } = await nextNumber(sequelize, "invoice", transaction);
  const sum = (key: string) => lines.reduce((s, l) => s + l[key], 0);
  const invoice = await m.Invoice.create({
    number: formatNumber("INV", fy, value), fy, orderId, shipmentId: shipment.shipmentId, type: isExchange ? "exchange" : "sale", referencesInvoiceId,
    includesOrderFees: includesFees, placeOfSupply: order.shipStateCode, taxableTotal: sum("taxableValue"), cgst: sum("cgst"), sgst: sum("sgst"), igst: sum("igst"), total: sum("total"),
  }, { transaction });
  await m.InvoiceLine.bulkCreate(lines.map((l) => ({ ...l, invoiceId: invoice.invoiceId })), { transaction });
  return invoice;
};

// Sends packed exchange replacements in their own parcel. The items the customer bought go in the order's one
// shipment instead (assignShipment in services/shipping.ts).
const shipExchange = async (sequelize: Sequelize, orderId: number, itemIds: number[], actor: Actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const order = await m.Order.findByPk(orderId, { transaction, lock: transaction.LOCK.UPDATE });
    need(order, "Order not found", 404);
    const items = await m.OrderItem.findAll({ where: { orderId, orderItemId: itemIds }, transaction });
    need(items.length && items.length === itemIds.length, "Some items are not part of this order");
    need(items.every((i) => i.exchangeOfOrderItemId), "Assign a shipping company to ship this order; only exchange replacements are shipped here");
    items.forEach((i) => need(i.status === "packed", `Item ${i.orderItemId} is ${i.status}; only packed items can ship`));
    const courier = await courierProvider.createShipment({ order, items, codAmount: 0 });
    const shipment = await m.Shipment.create({ orderId, direction: "forward", purpose: "exchange", courier: courier.courier, awb: courier.awb, labelKey: courier.labelKey, status: "shipped", codAmount: 0, eta: courier.eta, pickedUpAt: new Date() }, { transaction });
    await m.ShipmentItem.bulkCreate(items.map((i) => ({ shipmentId: shipment.shipmentId, orderItemId: i.orderItemId })), { transaction });
    await m.TrackingEvent.create({ shipmentId: shipment.shipmentId, status: "shipped", location: "Origin" }, { transaction });
    const invoice = await issueInvoice(sequelize, { order, items, shipment }, transaction);
    await orders.transitionUnits(sequelize, items, "shipped", { actorType: actor.type, actorId: actor.id, reason: `AWB ${courier.awb}` }, transaction);
    await messageSender.send(m, { recipientType: "customer", recipientId: order.customerId, channel: "sms", template: "shipped", payload: { orderNumber: order.number, awb: courier.awb } });
    return { shipment, invoice };
  });
};

// Moves a shipment to its next status (staff now, a courier webhook later) and its units with it.
// The parcel can only be handed over once every unit is packed; the invoice is issued when it leaves.
// returned: the units come back (RTO), with the credit note, and a refund when the order was prepaid.
const UNIT_STEPS: Record<string, string[]> = { shipped: ["shipped"], out_for_delivery: ["out_for_delivery"], delivered: ["delivered"], returned: ["rto", "rto_received"] };
const updateShipmentStatus = async (sequelize: Sequelize, shipmentId: number, status: string, { location, note }: { location?: string; note?: string } = {}, actor: Actor) => {
  const m = pod(sequelize);
  const found = await m.Shipment.findByPk(shipmentId, { attributes: ["orderId"], raw: true });
  need(found, "Shipment not found", 404);
  return sequelize.transaction(async (transaction: Transaction) => {
    const order = await m.Order.findByPk(found.orderId, { transaction, lock: transaction.LOCK.UPDATE }); // order first, like every other shipping change
    const shipment = await m.Shipment.findByPk(shipmentId, { transaction, lock: transaction.LOCK.UPDATE });
    const track = () => m.TrackingEvent.create({ shipmentId, status, location: location?.trim().slice(0, 120) || null, note: note?.trim().slice(0, 300) || null }, { transaction });
    if (shipment.direction === "reverse") {
      need(["picked", "delivered"].includes(status), "Unknown shipment status");
      await track();
      await shipment.update({ status }, { transaction });
      return { shipment };
    }
    need(MACHINES.shipment[status], "Unknown shipment status");
    need(status !== "cancelled", "Cancel the items on the order; the shipment is cancelled with them");
    assertTransition("shipment", shipment.status, status);
    const links = await m.ShipmentItem.findAll({ where: { shipmentId }, raw: true, transaction });
    const items = await m.OrderItem.findAll({ where: { orderItemId: links.map((l) => l.orderItemId) }, transaction });
    if (["ready_for_pickup", "shipped"].includes(status)) {
      const waiting = items.filter((i) => i.status !== "packed").length;
      need(!waiting, `${waiting} of ${items.length} items ${waiting === 1 ? "is" : "are"} not packed yet`, 409);
    }
    await track();
    let invoice = null;
    if (status === "shipped") {
      invoice = await issueInvoice(sequelize, { order, items, shipment }, transaction);
      const company = shipment.shippingCompanyId ? await m.ShippingCompany.findByPk(shipment.shippingCompanyId, { transaction }) : null;
      await messageSender.send(m, { recipientType: "customer", recipientId: order.customerId, channel: "sms", template: "shipped", payload: { orderNumber: order.number, courier: shipment.courier, awb: shipment.awb, trackingUrl: trackingUrlOf(company?.trackingUrlTemplate, shipment.awb) } });
    }
    for (const to of UNIT_STEPS[status] || []) {
      const moving = items.filter((i) => i.status !== to);
      await orders.transitionUnits(sequelize, moving, to, { actorType: actor.type, actorId: actor.id, reason: `shipment ${shipment.awb}: ${status}` }, transaction);
    }
    await shipment.update({ status, pickedUpAt: status === "shipped" ? new Date() : shipment.pickedUpAt, deliveredAt: status === "delivered" ? new Date() : shipment.deliveredAt }, { transaction });
    let creditNote = null;
    let refund = null;
    if (status === "returned") {
      // The invoice is reversed by a credit note; prepaid units are refunded, COD moves no money (doc 05 §5.4a).
      creditNote = await creditNoteFor(sequelize, items.map((i) => i.orderItemId), "rto", transaction, { includeFeeLines: true });
      if (order.paymentStatus === "paid") refund = await createRefund(sequelize, { order, items, reason: "rto", actor }, transaction);
    }
    if (["delivered", "returned"].includes(status)) await recomputeRtoStats(sequelize, transaction, shipment.orderId);
    return { shipment, invoice, creditNote, refund };
  });
};

// Credit note against the original invoice, copying stored amounts (never recomputed).
const creditNoteFor = async (sequelize: Sequelize, itemIds: number[], reason: string, transaction: Transaction, { includeFeeLines = false } = {}) => {
  const m = pod(sequelize);
  const unitLines = await m.InvoiceLine.findAll({ where: { orderItemId: itemIds }, transaction });
  if (!unitLines.length) return null; // never invoiced: no credit note needed
  const byInvoice: Record<string, any[]> = {};
  unitLines.forEach((l) => (byInvoice[l.invoiceId] ||= []).push(l));
  const notes = [];
  for (const [invoiceId, lines] of Object.entries(byInvoice)) {
    const invoice = await m.Invoice.findByPk(invoiceId, { include: [{ model: m.InvoiceLine, as: "lines" }], transaction });
    let toCredit = [...lines];
    if (includeFeeLines && invoice.includesOrderFees) {
      const unitIdsOnInvoice = invoice.lines.filter((l: any) => l.lineType === "unit").map((l: any) => l.invoiceLineId);
      const coversAllUnits = unitIdsOnInvoice.every((id: any) => toCredit.some((l) => l.invoiceLineId === id));
      if (coversAllUnits) toCredit = toCredit.concat(invoice.lines.filter((l: any) => l.lineType !== "unit"));
    }
    const credited = await m.CreditNoteLine.findAll({ where: { invoiceLineId: toCredit.map((l) => l.invoiceLineId) }, raw: true, transaction });
    toCredit = toCredit.filter((l) => !credited.some((c) => c.invoiceLineId === l.invoiceLineId));
    if (!toCredit.length) continue;
    const { fy, value } = await nextNumber(sequelize, "credit_note", transaction);
    const sum = (key: string) => toCredit.reduce((s, l) => s + Number(l[key]), 0);
    const note = await m.CreditNote.create({ number: formatNumber("CN", fy, value), fy, invoiceId: Number(invoiceId), reason, taxableTotal: sum("taxableValue"), cgst: sum("cgst"), sgst: sum("sgst"), igst: sum("igst"), total: sum("total") }, { transaction });
    await m.CreditNoteLine.bulkCreate(toCredit.map((l) => ({ creditNoteId: note.creditNoteId, invoiceLineId: l.invoiceLineId, taxableValue: l.taxableValue, cgst: l.cgst, sgst: l.sgst, igst: l.igst, total: l.total })), { transaction });
    notes.push(note);
  }
  return notes.length === 1 ? notes[0] : notes.length ? notes : null;
};

// Refund = Σ stored net_paid of the units (+ extraAmount, e.g. shipping on full cancellation). Never recomputed.
// Online: gateway refund now. COD: bank/UPI refund stays pending until staff mark it paid.
interface RefundInput {
  order: any;
  items: any[];
  extraAmount?: number; // paise on top of the items, e.g. the shipping fee
  reason: string;
  bankDetails?: any;
  actor: Actor;
}
const createRefund = async (sequelize: Sequelize, { order, items, extraAmount = 0, reason, bankDetails, actor }: RefundInput, transaction: Transaction) => {
  const m = pod(sequelize);
  const amount = items.reduce((s: number, i: any) => s + Number(i.netPaid), 0) + Number(extraAmount);
  if (!amount) return null;
  const payment = order.paymentMethod === "online" ? await m.Payment.findOne({ where: { orderId: order.orderId, status: { [Op.in]: ["captured", "refunded"] } }, transaction }) : null;
  const refund = await m.Refund.create({
    orderId: order.orderId, paymentId: payment?.paymentId || null, method: payment ? "gateway" : "bank_upi", amount, status: "pending", reason,
    bankDetailsEnc: bankDetails ? encrypt(JSON.stringify(bankDetails)) : null,
  }, { transaction });
  await m.RefundItem.bulkCreate(items.map((i: any) => ({ refundId: refund.refundId, orderItemId: i.orderItemId, amount: i.netPaid })), { transaction });
  if (payment) {
    const result = await paymentProvider.refund({ payment, amount });
    await refund.update({ status: "processed", gatewayRefundId: result.gatewayRefundId, processedAt: new Date() }, { transaction });
    await settleRefundedUnits(sequelize, items, actor, transaction);
  }
  await messageSender.send(m, { recipientType: "customer", recipientId: order.customerId, channel: "sms", template: payment ? "refund_done" : "refund_pending", payload: { orderNumber: order.number, amount } });
  return refund;
};

const settleRefundedUnits = async (sequelize: Sequelize, items: any, actor: Actor, transaction: Transaction) => {
  for (const item of items) {
    await item.update({ refundedAmount: Number(item.refundedAmount) + Number(item.netPaid) }, { transaction });
    const to = item.status === "return_picked" || item.status === "cancelled" || item.status === "rto_received" ? "refunded" : null;
    if (to) await orders.transitionUnits(sequelize, [item], to, { actorType: actor.type, actorId: actor.id, reason: "refund processed" }, transaction);
  }
};

// Staff mark a COD bank/UPI refund as paid.
const markRefundProcessed = async (sequelize: Sequelize, refundId: number, reference: string, actor: Actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const refund = await m.Refund.findByPk(refundId, { include: [{ model: m.RefundItem, as: "items" }], transaction, lock: transaction.LOCK.UPDATE });
    need(refund, "Refund not found", 404);
    need(refund.status === "pending", `Refund is already ${refund.status}`);
    await refund.update({ status: "processed", gatewayRefundId: reference || null, processedAt: new Date() }, { transaction });
    const items = await m.OrderItem.findAll({ where: { orderItemId: refund.items.map((i: any) => i.orderItemId) }, transaction });
    await settleRefundedUnits(sequelize, items, actor, transaction);
    return refund;
  });
};

// ---- Returns & exchanges (F-46, F-47, doc 04 §4.6) ----

const deliveredAt = async (m: PodModels, itemId: any, transaction: Transaction) => {
  const link = await m.ShipmentItem.findOne({ where: { orderItemId: itemId }, include: [], raw: true, transaction });
  if (!link) return null;
  const shipment = await m.Shipment.findByPk(link.shipmentId, { transaction });
  return shipment?.deliveredAt || null;
};

// Same-price, in-stock sizes of the same style and colour (MVP size exchange).
const exchangeOptions = async (sequelize: Sequelize, orderItemId: number) => {
  const m = pod(sequelize);
  const item = await m.OrderItem.findByPk(orderItemId, { include: [{ model: m.Sku, as: "sku" }] });
  need(item, "Item not found", 404);
  return m.Sku.findAll({
    where: { productStyleId: item.sku.productStyleId, styleColourId: item.sku.styleColourId, sizeSurcharge: item.sku.sizeSurcharge, stockStatus: { [Op.ne]: "out" }, isActive: true, isRemoved: false, skuId: { [Op.ne]: item.skuId } },
    attributes: ["skuId", "size", "skuCode", "stockStatus"],
  });
};

const createReturn = async (sequelize: Sequelize, orderId: number, lines: any, actor: Actor) => {
  const m = pod(sequelize);
  need(Array.isArray(lines) && lines.length, "Choose at least one item to return");
  const settings = await getSettings(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const order = await m.Order.findByPk(orderId, { transaction });
    need(order, "Order not found", 404);
    const items = await m.OrderItem.findAll({ where: { orderId, orderItemId: lines.map((l) => l.orderItemId) }, include: [{ model: m.Sku, as: "sku" }], transaction });
    need(items.length === lines.length, "Some items are not part of this order");
    const windowMs = Number(settings.get("returns.windowDays")) * 86400000;
    for (const line of lines) {
      const item = items.find((i) => i.orderItemId === Number(line.orderItemId));
      need(item.status === "delivered", `Item ${item.orderItemId} is ${item.status}; only delivered items can be returned`);
      const at = await deliveredAt(m, item.orderItemId, transaction);
      need(at && Date.now() - +at <= windowMs, `Item ${item.orderItemId} is outside the ${settings.get("returns.windowDays")}-day return window`);
      need(["defect", "wrong_item", "wrong_size", "size_exchange"].includes(line.reason), "Reason must be defect, wrong_item, wrong_size or size_exchange");
      if (["defect", "wrong_item"].includes(line.reason)) need(Array.isArray(line.photoKeys) && line.photoKeys.length, "Photos are required for defect or wrong item");
      if (line.exchangeSkuId) {
        const options = await exchangeOptions(sequelize, item.orderItemId);
        need(options.some((o) => o.skuId === Number(line.exchangeSkuId)), "That size is not available at the same price; offer return + new order");
      }
    }
    const request = await m.ReturnRequest.create({ orderId, customerId: order.customerId, status: "requested" }, { transaction });
    await m.ReturnItem.bulkCreate(lines.map((l) => ({ returnRequestId: request.returnRequestId, orderItemId: l.orderItemId, reason: l.reason, photoKeys: l.photoKeys || null, exchangeSkuId: l.exchangeSkuId || null })), { transaction });
    await orders.transitionUnits(sequelize, items, "return_requested", { actorType: actor.type, actorId: actor.id, reason: "return requested" }, transaction);
    return request;
  });
};

const loadReturn = async (m: PodModels, id: number, transaction: Transaction) => {
  const request = await m.ReturnRequest.findByPk(id, { include: [{ model: m.ReturnItem, as: "items", include: [{ model: m.OrderItem, as: "orderItem" }] }], transaction, lock: transaction ? transaction.LOCK.UPDATE : undefined });
  need(request, "Return not found", 404);
  return request;
};

// approve -> reverse pickup scheduled; reject -> units return_rejected.
const decideReturn = async (sequelize: Sequelize, id: number, decision: any, note: string, actor: Actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const request = await loadReturn(m, id, transaction);
    const items = request.items.map((ri: any) => ri.orderItem);
    if (decision === "reject") {
      assertTransition("return", request.status, "rejected");
      await request.update({ status: "rejected", decidedBy: actor.id, decidedAt: new Date(), decisionNote: note || null }, { transaction });
      await m.ReturnItem.update({ outcome: "rejected" }, { where: { returnRequestId: id }, transaction });
      await orders.transitionUnits(sequelize, items, "return_rejected", { actorType: actor.type, actorId: actor.id, reason: note || "return rejected" }, transaction);
      return request;
    }
    need(decision === "approve", "Decision must be approve or reject");
    assertTransition("return", request.status, "approved");
    for (const ri of request.items) {
      if (!ri.exchangeSkuId) continue;
      const sku = await m.Sku.findByPk(ri.exchangeSkuId, { transaction });
      need(sku.stockStatus !== "out", `Exchange size ${sku.size} went out of stock; offer a refund`);
    }
    const pickup = await courierProvider.createReversePickup({ request });
    const shipment = await m.Shipment.create({ orderId: request.orderId, direction: "reverse", purpose: "return_pickup", courier: pickup.courier, awb: pickup.awb, status: "pickup_scheduled" }, { transaction });
    await m.ShipmentItem.bulkCreate(items.map((i: any) => ({ shipmentId: shipment.shipmentId, orderItemId: i.orderItemId })), { transaction });
    await request.update({ status: "pickup_scheduled", pickupShipmentId: shipment.shipmentId, decidedBy: actor.id, decidedAt: new Date(), decisionNote: note || null }, { transaction });
    return request;
  });
};

const markReturnPicked = async (sequelize: Sequelize, id: number, actor: Actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const request = await loadReturn(m, id, transaction);
    assertTransition("return", request.status, "picked");
    await request.update({ status: "picked" }, { transaction });
    if (request.pickupShipmentId) await m.Shipment.update({ status: "picked", pickedUpAt: new Date() }, { where: { shipmentId: request.pickupShipmentId }, transaction });
    await orders.transitionUnits(sequelize, request.items.map((ri: any) => ri.orderItem), "return_picked", { actorType: actor.type, actorId: actor.id, reason: "reverse pickup done" }, transaction);
    return request;
  });
};

// QC per returned unit. pass + refund: credit note + refund net_paid. pass + exchange: credit note + replacement unit
// copying money and tax (no money moves). fail: unit return_rejected (shipped back).
const qcReturnItem = async (sequelize: Sequelize, returnId: number, returnItemId: number, { result, outcome, bankDetails }: { result: string; outcome?: string; bankDetails?: any }, actor: Actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction: Transaction) => {
    const request = await loadReturn(m, returnId, transaction);
    need(request.status === "picked", "QC happens after the reverse pickup");
    const ri = request.items.find((x: any) => x.returnItemId === Number(returnItemId));
    need(ri, "Return item not found", 404);
    need(ri.qcResult === "pending", "This item already has a QC result");
    const item = await m.OrderItem.findByPk(ri.orderItemId, { transaction });
    const order = await m.Order.findByPk(item.orderId, { transaction });
    let creditNote = null;
    let refund = null;
    let replacement = null;
    if (result === "fail") {
      await ri.update({ qcResult: "fail", outcome: "rejected" }, { transaction });
      await orders.transitionUnits(sequelize, [item], "return_rejected", { actorType: actor.type, actorId: actor.id, reason: "return QC failed" }, transaction);
    } else {
      need(result === "pass", "Result must be pass or fail");
      const wantsExchange = outcome ? outcome === "exchange" : Boolean(ri.exchangeSkuId);
      if (wantsExchange) {
        need(ri.exchangeSkuId, "No exchange size was chosen; refund instead");
        const sku = await m.Sku.findByPk(ri.exchangeSkuId, { include: [{ model: m.StyleColour, as: "colour" }], transaction });
        if (sku.stockStatus === "out") throw new HttpError(409, "Exchange size is out of stock; refund instead");
        creditNote = await creditNoteFor(sequelize, [item.orderItemId], "exchange", transaction);
        replacement = await m.OrderItem.create({
          ...item.get({ plain: true }), orderItemId: undefined, createdAt: undefined, updatedAt: undefined,
          skuId: sku.skuId, variantSnap: { ...item.variantSnap, size: sku.size, skuCode: sku.skuCode }, status: "confirmed",
          exchangeOfOrderItemId: item.orderItemId, refundedAmount: 0, printFileKey: null, flag: null,
        }, { transaction });
        await m.OrderItemEvent.create({ orderItemId: replacement.orderItemId, toStatus: "confirmed", actorType: actor.type, actorId: actor.id, reason: `exchange of item ${item.orderItemId}` }, { transaction });
        await ri.update({ qcResult: "pass", outcome: "exchange" }, { transaction });
        await orders.transitionUnits(sequelize, [item], "exchanged", { actorType: actor.type, actorId: actor.id, reason: `replaced by item ${replacement.orderItemId}` }, transaction);
      } else {
        creditNote = await creditNoteFor(sequelize, [item.orderItemId], "return", transaction);
        await ri.update({ qcResult: "pass", outcome: "refund" }, { transaction });
        need(order.paymentMethod === "online" || bankDetails, "COD refunds need the customer's bank or UPI details");
        refund = await createRefund(sequelize, { order, items: [item], reason: "return", bankDetails, actor }, transaction);
      }
    }
    const open = await m.ReturnItem.count({ where: { returnRequestId: request.returnRequestId, qcResult: "pending" }, transaction });
    if (!open) await request.update({ status: "closed" }, { transaction });
    return { creditNote, refund, replacement };
  });
};

// ---- Blank stock (F-48, doc 04 §4.10) ----

const setStockStatus = async (sequelize: Sequelize, skuIds: number[], to: string, { restockEta }: { restockEta?: string | null } = {}, actor: Actor) => {
  const m = pod(sequelize);
  need(["in_stock", "low", "out"].includes(to), "Stock status must be in_stock, low or out");
  return sequelize.transaction(async (transaction: Transaction) => {
    const skus = await m.Sku.findAll({ where: { skuId: skuIds, isRemoved: false }, transaction });
    need(skus.length === skuIds.length, "Some SKUs were not found");
    let changed = 0;
    for (const sku of skus) {
      if (sku.stockStatus === to) continue;
      await m.StockEvent.create({ skuId: sku.skuId, fromStatus: sku.stockStatus, toStatus: to, actorType: actor.type, actorId: actor.id }, { transaction });
      await sku.update({ stockStatus: to, restockEta: restockEta || null, stockUpdatedByType: actor.type, stockUpdatedById: actor.id, stockUpdatedAt: new Date() }, { transaction });
      changed += 1;
    }
    const flagged = await stockoutSweep(sequelize, transaction);
    return { changed, flagged };
  });
};

// Flags open units on out-of-stock blanks (and clears the flag once back in stock); alerts staff.
const stockoutSweep = async (sequelize: Sequelize, transaction: Transaction) => {
  const m = pod(sequelize);
  const outSkus = (await m.Sku.findAll({ where: { stockStatus: "out" }, attributes: ["skuId"], raw: true, transaction })).map((s) => s.skuId);
  await m.OrderItem.update({ flag: null }, { where: { flag: "stock_out", ...(outSkus.length ? { skuId: { [Op.notIn]: outSkus } } : {}) }, transaction });
  if (!outSkus.length) return 0;
  const [count] = await m.OrderItem.update({ flag: "stock_out" }, { where: { skuId: outSkus, status: { [Op.in]: ["pending_payment", "confirmed"] }, flag: { [Op.is]: null } }, transaction });
  if (count) await messageSender.send(m, { recipientType: "staff", channel: "email", template: "stockout_affects_orders", payload: { units: count } });
  return count;
};

// RTO rate per phone and pincode (job: rto-stats). Pass orderId to refresh just that order's keys.
const recomputeRtoStats = async (sequelize: Sequelize, transaction: Transaction, orderId?: number) => {
  const m = pod(sequelize);
  const scope = orderId ? await m.Order.findByPk(orderId, { transaction }) : null;
  const where = scope ? { [Op.or]: [{ verifiedPhone: scope.verifiedPhone }] } : {};
  const all = await m.Order.findAll({ where, include: [{ model: m.OrderItem, as: "items", attributes: ["status"] }], transaction });
  const pinScope = scope ? scope.shippingAddress.pincode : null;
  const pinOrders = pinScope ? (await m.Order.findAll({ include: [{ model: m.OrderItem, as: "items", attributes: ["status"] }], transaction })).filter((o) => o.shippingAddress?.pincode === pinScope) : all;
  const tally = (list: any, keyOf: any, keyType: any) => {
    const stats: Record<string, any> = {};
    list.forEach((o: any) => {
      const key = keyOf(o);
      if (!key) return;
      const s = (stats[key] ||= { keyType, key, orders: 0, delivered: 0, rto: 0 });
      const settled = o.items.some((i: any) => ["delivered", "completed", "return_requested", "return_picked", "return_rejected", "refunded", "exchanged"].includes(i.status));
      const rto = o.items.some((i: any) => ["rto", "rto_received"].includes(i.status));
      if (!settled && !rto) return;
      s.orders += 1;
      if (rto) s.rto += 1; else s.delivered += 1;
    });
    return Object.values(stats).map((s) => ({ ...s, rateBp: s.orders ? Math.round((s.rto * 10000) / s.orders) : 0 }));
  };
  const rows = [...tally(all, (o: any) => o.verifiedPhone, "phone"), ...tally(pinOrders, (o: any) => o.shippingAddress?.pincode, "pincode")];
  for (const row of rows) await m.RtoStat.upsert({ ...row, isActive: true, isRemoved: false }, { transaction });
  return rows.length;
};

export {
  releaseToProduction, updatePrintJob, shipmentAdvice, shipExchange, updateShipmentStatus, creditNoteFor, createRefund, markRefundProcessed,
  exchangeOptions, createReturn, decideReturn, markReturnPicked, qcReturnItem, setStockStatus, stockoutSweep, recomputeRtoStats,
};
