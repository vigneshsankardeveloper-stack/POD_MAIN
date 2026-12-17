// Admin → Orders, Fulfilment & print jobs, Returns & refunds (doc 02 D6/D7/D8; doc 03 F-40..F-48).
const express = require("express");
const { Op } = require("sequelize");
const { authenticateToken, requireMenu } = require("../../middlewares/verification");
const { pod } = require("../../models/pod");
const { actorOf } = require("../../utils/adminCrud");
const { handle, need, writeAudit } = require("../../services/platform");
const orders = require("../../services/orders");
const ful = require("../../services/fulfilment");
const { grossMargin } = require("../../services/money");

const router = express.Router();
router.use(authenticateToken());
const ORDERS = "/orders";
const FULFIL = "/fulfilment";
const RETURNS = "/returns";
const ids = (value) => (Array.isArray(value) ? value : [value]).map(Number).filter(Boolean);

// ---- Orders ----

router.get("/orders", requireMenu(ORDERS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const where = {};
  if (req.query.paymentStatus) where.paymentStatus = req.query.paymentStatus;
  if (req.query.paymentMethod) where.paymentMethod = req.query.paymentMethod;
  if (req.query.status) where.derivedStatus = { [Op.like]: `${req.query.status}%` };
  if (req.query.search) where[Op.or] = [{ number: { [Op.like]: `%${req.query.search}%` } }, { verifiedPhone: { [Op.like]: `%${req.query.search}%` } }];
  if (req.query.from) where.placedAt = { ...(where.placedAt || {}), [Op.gte]: new Date(req.query.from) };
  if (req.query.to) where.placedAt = { ...(where.placedAt || {}), [Op.lte]: new Date(`${req.query.to}T23:59:59`) };
  const rows = await m.Order.findAll({
    where,
    include: [{ model: m.Customer, as: "customer", attributes: ["id", "name", "phone"] }, { model: m.OrderItem, as: "items", attributes: ["id", "status", "flag"] }],
    order: [["id", "DESC"]],
    limit: Math.min(Number(req.query.limit) || 300, 1000),
  });
  return { data: rows.map((o) => ({ ...o.get({ plain: true }), units: o.items.length, flagged: o.items.some((i) => i.flag), items: undefined })) };
}));

router.get("/orders/:id", requireMenu(ORDERS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const order = await m.Order.findByPk(req.params.id, {
    include: [
      { model: m.Customer, as: "customer" },
      { model: m.Coupon, as: "coupon", attributes: ["id", "code", "type"] },
      { model: m.OrderItem, as: "items", include: [{ model: m.OrderItemEvent, as: "events" }, { model: m.PrintJob, as: "printJobs" }] },
      { model: m.OrderNote, as: "notes" },
      { model: m.Payment, as: "payments", attributes: { exclude: ["raw"] } },
      { model: m.CodDecision, as: "codDecisions" },
      { model: m.Shipment, as: "shipments", include: [{ model: m.ShipmentItem, as: "items" }, { model: m.TrackingEvent, as: "tracking" }] },
      { model: m.Invoice, as: "invoices", include: [{ model: m.InvoiceLine, as: "lines" }, { model: m.CreditNote, as: "creditNotes", include: [{ model: m.CreditNoteLine, as: "lines" }] }] },
      { model: m.ReturnRequest, as: "returns", include: [{ model: m.ReturnItem, as: "items" }] },
      { model: m.Refund, as: "refunds", attributes: { exclude: ["bankDetailsEnc"] }, include: [{ model: m.RefundItem, as: "items" }] },
    ],
    order: [[{ model: m.OrderItem, as: "items" }, "id", "ASC"], [{ model: m.OrderNote, as: "notes" }, "id", "DESC"]],
  });
  need(order, "Order not found", 404);
  const data = order.get({ plain: true });
  data.items.forEach((i) => (i.grossMargin = grossMargin(i)));
  data.shipmentAdvice = await ful.shipmentAdvice(req.sequelize, order.id);
  return { data };
}));

// Quote (no writes): prices, discount allocation, tax split, totals and whether COD is allowed.
router.post("/orders/quote", requireMenu(ORDERS, "write"), handle(async (req) => {
  const m = pod(req.sequelize);
  const phone = orders.normalisePhone(req.body.phone);
  orders.validateAddress(req.body.address);
  const customer = await m.Customer.findOne({ where: { phone } });
  const q = await orders.quote(req.sequelize, { lines: req.body.lines, couponCode: req.body.couponCode, customer, phone, address: req.body.address, method: req.body.paymentMethod || "online" });
  return { data: { units: q.units, totals: q.totals, cod: q.cod, intraState: q.intraState } };
}));

// Manual order (phone/WhatsApp orders, and dev testing until the storefront checkout exists).
router.post("/orders", requireMenu(ORDERS, "write"), handle(async (req) => {
  const result = await orders.createOrder(req.sequelize, { ...req.body, source: "admin" }, await actorOf(req));
  await writeAudit(req, "create", "Order", result.order.id, null, { number: result.order.number, replay: result.replay });
  return { status: result.replay ? 200 : 201, message: result.replay ? "Order already created" : `Order ${result.order.number} created`, data: result.order };
}));

// Sandbox payment capture (stands in for the gateway webhook until Razorpay keys exist, Q21).
router.post("/orders/:id/confirm-payment", requireMenu(ORDERS, "write"), handle(async (req) => {
  const order = await orders.confirmPayment(req.sequelize, req.params.id, req.body, await actorOf(req));
  await writeAudit(req, "confirm_payment", "Order", order.id, null, { paymentStatus: order.paymentStatus });
  return { message: "Payment recorded; order confirmed", data: order };
}));

router.post("/orders/:id/cancel", requireMenu(ORDERS, "write"), handle(async (req) => {
  const actor = await actorOf(req);
  need(String(req.body.reason || "").trim(), "Give a reason for the cancellation");
  const result = await orders.cancelUnits(req.sequelize, Number(req.params.id), ids(req.body.itemIds), { actorType: actor.type, actorId: actor.id, reason: req.body.reason });
  await writeAudit(req, "cancel_items", "Order", req.params.id, null, { itemIds: req.body.itemIds, reason: req.body.reason, refund: result.refund?.amount });
  return { message: `${result.cancelled} item(s) cancelled${result.refund ? `; refund of ₹${(Number(result.refund.amount) / 100).toFixed(2)} ${result.refund.status}` : ""}`, data: result };
}));

router.post("/orders/:id/release", requireMenu(ORDERS, "write"), handle(async (req) => {
  const m = pod(req.sequelize);
  const itemIds = req.body.itemIds ? ids(req.body.itemIds) : (await m.OrderItem.findAll({ where: { orderId: req.params.id, status: "confirmed" }, attributes: ["id"], raw: true })).map((i) => i.id);
  const n = await ful.releaseToProduction(req.sequelize, itemIds, await actorOf(req));
  await writeAudit(req, "release_to_production", "Order", req.params.id, null, { itemIds });
  return { message: `${n} item(s) sent to production` };
}));

router.post("/orders/:id/notes", requireMenu(ORDERS, "read"), handle(async (req) => {
  const body = String(req.body.body || "").trim();
  need(body, "Write a note");
  const note = await pod(req.sequelize).OrderNote.create({ orderId: req.params.id, staffId: req.user.userId, body: body.slice(0, 2000) });
  return { status: 201, message: "Note added", data: note };
}));

router.post("/orders/:id/shipments", requireMenu(FULFIL, "write"), handle(async (req) => {
  const result = await ful.createShipment(req.sequelize, Number(req.params.id), ids(req.body.itemIds), await actorOf(req));
  await writeAudit(req, "create_shipment", "Order", req.params.id, null, { shipmentId: result.shipment.id, awb: result.shipment.awb, invoice: result.invoice.number });
  return { status: 201, message: `Shipped with AWB ${result.shipment.awb}; invoice ${result.invoice.number}`, data: result };
}));

router.post("/orders/:id/returns", requireMenu(RETURNS, "write"), handle(async (req) => {
  const request = await ful.createReturn(req.sequelize, Number(req.params.id), req.body.items, await actorOf(req));
  await writeAudit(req, "create_return", "ReturnRequest", request.id, null, { orderId: req.params.id, items: req.body.items });
  return { status: 201, message: "Return requested", data: request };
}));

router.get("/order-items/:id/exchange-options", requireMenu(RETURNS, "read"), handle(async (req) => ({ data: await ful.exchangeOptions(req.sequelize, req.params.id) })));

// Printable invoice / credit note data (PDF rendering is pending; the UI prints this view).
router.get("/invoices/:id", requireMenu(ORDERS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const invoice = await m.Invoice.findByPk(req.params.id, { include: [{ model: m.InvoiceLine, as: "lines" }, { model: m.CreditNote, as: "creditNotes", include: [{ model: m.CreditNoteLine, as: "lines" }] }] });
  need(invoice, "Invoice not found", 404);
  const order = await m.Order.findByPk(invoice.orderId, { attributes: ["number", "shippingAddress", "verifiedPhone", "placedAt"] });
  return { data: { invoice, order } };
}));

// ---- Fulfilment & print jobs ----

router.get("/print-jobs", requireMenu(FULFIL, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const actor = await actorOf(req);
  const where = {};
  if (req.query.status) where.status = req.query.status;
  if (actor.partnerId) where.partnerId = actor.partnerId; // partners see only their own jobs
  const jobs = await m.PrintJob.findAll({
    where,
    include: [{ model: m.OrderItem, as: "orderItem", attributes: ["id", "orderId", "status", "designTitleSnap", "variantSnap", "printSpecId", "placementId", "flag"], include: [{ model: m.Order, as: "order", attributes: ["id", "number", "placedAt"] }] }, { model: m.PrintPartner, as: "partner", attributes: ["id", "name"] }],
    order: [["queuedAt", "ASC"]],
    limit: 1000,
  });
  return { data: jobs };
}));

router.put("/print-jobs/:id/status", requireMenu(FULFIL, "write"), handle(async (req) => {
  const result = await ful.updatePrintJob(req.sequelize, req.params.id, req.body.status, req.body, await actorOf(req));
  await writeAudit(req, "print_job_status", "PrintJob", req.params.id, null, { status: req.body.status, reprint: result.reprint?.id });
  return { message: result.reprint ? `QC failed; reprint attempt ${result.reprint.attempt} queued` : `Job is now ${req.body.status}`, data: result };
}));

// Orders with packed units waiting to ship, with the ship-or-wait advice.
router.get("/ready-to-ship", requireMenu(FULFIL, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const packed = await m.OrderItem.findAll({ where: { status: "packed" }, attributes: ["orderId"], group: ["orderId"], raw: true });
  const rows = [];
  for (const { orderId } of packed) {
    const order = await m.Order.findByPk(orderId, { attributes: ["id", "number", "paymentMethod", "placedAt", "derivedStatus"] });
    rows.push({ ...order.get({ plain: true }), ...(await ful.shipmentAdvice(req.sequelize, orderId)) });
  }
  return { data: rows };
}));

router.get("/shipments", requireMenu(FULFIL, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const where = {};
  if (req.query.status) where.status = req.query.status;
  if (req.query.direction) where.direction = req.query.direction;
  const rows = await m.Shipment.findAll({ where, include: [{ model: m.Order, as: "order", attributes: ["id", "number", "paymentMethod"] }, { model: m.ShipmentItem, as: "items" }, { model: m.Invoice, as: "invoice", attributes: ["id", "number", "total"] }], order: [["id", "DESC"]], limit: 1000 });
  return { data: rows };
}));

router.put("/shipments/:id/status", requireMenu(FULFIL, "write"), handle(async (req) => {
  const result = await ful.updateShipmentStatus(req.sequelize, req.params.id, req.body.status, req.body, await actorOf(req));
  await writeAudit(req, "shipment_status", "Shipment", req.params.id, null, { status: req.body.status });
  return { message: `Shipment is now ${req.body.status}${result.creditNote ? "; credit note issued" : ""}${result.refund ? "; refund created" : ""}`, data: result };
}));

// ---- Returns & refunds ----

router.get("/returns", requireMenu(RETURNS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const rows = await m.ReturnRequest.findAll({
    where: req.query.status ? { status: req.query.status } : {},
    include: [{ model: m.Order, as: "order", attributes: ["id", "number", "paymentMethod"] }, { model: m.Customer, as: "customer", attributes: ["id", "name", "phone"] }, { model: m.ReturnItem, as: "items", include: [{ model: m.OrderItem, as: "orderItem", attributes: ["id", "designTitleSnap", "variantSnap", "netPaid", "status"] }] }],
    order: [["id", "DESC"]],
    limit: 1000,
  });
  return { data: rows };
}));

router.post("/returns/:id/decision", requireMenu(RETURNS, "write"), handle(async (req) => {
  const request = await ful.decideReturn(req.sequelize, req.params.id, req.body.decision, req.body.note, await actorOf(req));
  await writeAudit(req, `return_${req.body.decision}`, "ReturnRequest", request.id, null, { status: request.status, note: req.body.note });
  return { message: req.body.decision === "approve" ? "Approved; reverse pickup scheduled" : "Return rejected", data: request };
}));

router.post("/returns/:id/picked", requireMenu(RETURNS, "write"), handle(async (req) => {
  const request = await ful.markReturnPicked(req.sequelize, req.params.id, await actorOf(req));
  await writeAudit(req, "return_picked", "ReturnRequest", request.id, null, { status: request.status });
  return { message: "Marked as picked up; ready for QC", data: request };
}));

router.post("/returns/:id/items/:itemId/qc", requireMenu(RETURNS, "write"), handle(async (req) => {
  const result = await ful.qcReturnItem(req.sequelize, req.params.id, req.params.itemId, req.body, await actorOf(req));
  await writeAudit(req, "return_qc", "ReturnItem", req.params.itemId, null, { result: req.body.result, outcome: req.body.outcome, refund: result.refund?.id, creditNote: result.creditNote?.number, replacement: result.replacement?.id });
  const parts = [req.body.result === "fail" ? "QC failed; item goes back to the customer" : "QC passed"];
  if (result.creditNote) parts.push(`credit note ${result.creditNote.number || "issued"}`);
  if (result.refund) parts.push(`refund ₹${(Number(result.refund.amount) / 100).toFixed(2)} ${result.refund.status}`);
  if (result.replacement) parts.push(`replacement item ${result.replacement.id} created`);
  return { message: parts.join("; "), data: result };
}));

router.get("/refunds", requireMenu(RETURNS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const rows = await m.Refund.findAll({ where: req.query.status ? { status: req.query.status } : {}, attributes: { exclude: ["bankDetailsEnc"] }, include: [{ model: m.RefundItem, as: "items" }], order: [["id", "DESC"]], limit: 1000 });
  const orderIds = [...new Set(rows.map((r) => r.orderId))];
  const numbers = Object.fromEntries((await m.Order.findAll({ where: { id: orderIds }, attributes: ["id", "number", "paymentMethod"], raw: true })).map((o) => [o.id, o]));
  return { data: rows.map((r) => ({ ...r.get({ plain: true }), order: numbers[r.orderId] })) };
}));

// Finance/Ops mark a COD bank/UPI refund as paid (Owner, Ops, Finance per doc 05 §5.8 via the Returns menu).
router.post("/refunds/:id/processed", requireMenu(RETURNS, "write"), handle(async (req) => {
  const refund = await ful.markRefundProcessed(req.sequelize, req.params.id, req.body.reference, await actorOf(req));
  await writeAudit(req, "refund_processed", "Refund", refund.id, null, { reference: req.body.reference });
  return { message: "Refund marked as paid", data: refund };
}));

module.exports = router;
