// Admin → Orders, Fulfilment & print jobs, Returns & refunds (doc 02 D6/D7/D8; doc 03 F-40..F-48).
import express, { type Request, type Response } from "express";
import { Op } from "sequelize";
import sharp from "sharp";
import { authenticateToken, requireMenu } from "../../middlewares/verification";
import { pod, type PodModels } from "../../models/pod";
import { actorOf, adminCrud } from "../../utils/adminCrud";
import { handle, need, writeAudit } from "../../services/platform";
import * as orders from "../../services/orders";
import * as ful from "../../services/fulfilment";
import * as shipping from "../../services/shipping";
import { grossMargin } from "../../services/money";
import { orderItemPictures } from "../store";
import { artFile, printDetails } from "../../services/artwork";

const router = express.Router();
router.use(authenticateToken());
const ORDERS = "/orders";
const FULFIL = "/fulfilment";
const RETURNS = "/returns";
const COMPANIES = "/shipping-companies";
const ids = (value: any) => (Array.isArray(value) ? value : [value]).map(Number).filter(Boolean);

// The order's one sale shipment, for lists (return pickups and exchange parcels are left out).
const saleShipment = (m: PodModels) => ({ model: m.Shipment, as: "shipments", where: { purpose: "sale" }, required: false, attributes: ["shipmentId", "status", "courier", "awb", "eta"] });

// What the screens show about an item's artwork; the storage key stays on the server.
const printView = (d: any) => (d ? { hasFile: Boolean(artFile(d.storageKey)), own: d.own, widthPx: d.widthPx, heightPx: d.heightPx, method: d.method, printMm: d.printMm, leftMm: d.leftMm, topMm: d.topMm, cut: d.cut, spot: d.spot } : null);
// A small picture for the lists; ?download=1 saves the full file, named after the order.
const sendArtwork = async (req: Request, res: Response, orderItemId: number) => {
  const m = pod(req.sequelize);
  const details = (await printDetails(m, [orderItemId])).get(orderItemId);
  const file = artFile(details?.storageKey);
  need(details && file, "Artwork file is missing", 404);
  res.setHeader("Cache-Control", "private, max-age=300");
  if (!req.query.download) {
    res.setHeader("Content-Type", "image/webp");
    res.end(await sharp(file as string, { limitInputPixels: 150e6 }).rotate().resize(200, 200, { fit: "inside" }).webp().toBuffer());
    return;
  }
  const item = await m.OrderItem.findByPk(orderItemId, { attributes: ["orderItemId"], include: [{ model: m.Order, as: "order", attributes: ["number"] }] });
  res.setHeader("Content-Type", details.mime);
  res.setHeader("Content-Disposition", `attachment; filename="${item.order.number}-item-${orderItemId}.${String(file).split(".").pop()}"`);
  await new Promise<void>((resolve, reject) => res.sendFile(file as string, (err) => (err ? reject(err) : resolve())));
};

// ---- Orders ----

router.get("/orders", requireMenu(ORDERS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const where: Record<string | symbol, any> = {};
  if (req.query.paymentStatus) where.paymentStatus = req.query.paymentStatus;
  if (req.query.paymentMethod) where.paymentMethod = req.query.paymentMethod;
  if (req.query.status) where.derivedStatus = { [Op.like]: `${req.query.status}%` };
  if (req.query.search) where[Op.or] = [{ number: { [Op.like]: `%${req.query.search}%` } }, { verifiedPhone: { [Op.like]: `%${req.query.search}%` } }];
  if (req.query.from) where.placedAt = { ...(where.placedAt || {}), [Op.gte]: new Date(req.query.from) };
  if (req.query.to) where.placedAt = { ...(where.placedAt || {}), [Op.lte]: new Date(`${req.query.to}T23:59:59`) };
  const rows = await m.Order.findAll({
    where,
    include: [{ model: m.Customer, as: "customer", attributes: ["customerId", "name", "phone"] }, { model: m.OrderItem, as: "items", attributes: ["orderItemId", "status", "flag", "exchangeOfOrderItemId", ...(req.query.pictures ? ["designTitleSnap", "variantSnap"] : [])] }, saleShipment(m)],
    order: [["orderId", "DESC"]],
    limit: Math.min(Number(req.query.limit) || 300, 1000),
  });
  // ?pictures=1 (dashboard): each order's first item with its picture.
  const pictures = req.query.pictures && rows.length <= 50 ? await orderItemPictures(m, rows.map((o) => o.items[0]?.orderItemId).filter(Boolean)) : null;
  const firstItem = (o: any) => { const i = o.items[0]; return i ? { title: i.designTitleSnap, variant: i.variantSnap, ...pictures?.get(i.orderItemId) } : null; };
  return { data: rows.map((o) => {
    const [shipment = null] = o.shipments;
    return { ...o.get({ plain: true }), units: o.items.length, ...(pictures && { firstItem: firstItem(o) }), flagged: o.items.some((i: any) => i.flag), items: undefined, shipments: undefined, shipment, shippingStatus: shipping.shippingStatusOf(o, o.items, shipment) };
  }) };
}));

router.get("/orders/:id", requireMenu(ORDERS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const order = await m.Order.findByPk(req.params.id, {
    include: [
      { model: m.Customer, as: "customer" },
      { model: m.Coupon, as: "coupon", attributes: ["couponId", "code", "type"] },
      { model: m.OrderItem, as: "items", include: [{ model: m.OrderItemEvent, as: "events" }, { model: m.PrintJob, as: "printJobs" }] },
      { model: m.OrderNote, as: "notes" },
      { model: m.Payment, as: "payments", attributes: { exclude: ["raw"] } },
      { model: m.CodDecision, as: "codDecisions" },
      { model: m.Shipment, as: "shipments", include: [{ model: m.ShipmentItem, as: "items" }, { model: m.TrackingEvent, as: "tracking", attributes: { exclude: ["raw"] } }, { model: m.ShippingCompany, as: "company", attributes: ["shippingCompanyId", "name", "contactPhone", "contactEmail", "trackingUrlTemplate"] }] },
      { model: m.Invoice, as: "invoices", include: [{ model: m.InvoiceLine, as: "lines" }, { model: m.CreditNote, as: "creditNotes", include: [{ model: m.CreditNoteLine, as: "lines" }] }] },
      { model: m.ReturnRequest, as: "returns", include: [{ model: m.ReturnItem, as: "items" }] },
      { model: m.Refund, as: "refunds", attributes: { exclude: ["bankDetailsEnc"] }, include: [{ model: m.RefundItem, as: "items" }] },
    ],
    order: [[{ model: m.OrderItem, as: "items" }, "orderItemId", "ASC"], [{ model: m.OrderNote, as: "notes" }, "orderNoteId", "DESC"], [{ model: m.Shipment, as: "shipments" }, { model: m.TrackingEvent, as: "tracking" }, "shipmentTrackingHistoryId", "DESC"]],
  });
  need(order, "Order not found", 404);
  const data = order.get({ plain: true });
  const details = await printDetails(m, data.items.map((i: any) => i.orderItemId));
  data.items.forEach((i: any) => { i.grossMargin = grossMargin(i); i.print = printView(details.get(i.orderItemId)); });
  data.shipmentAdvice = await ful.shipmentAdvice(req.sequelize, order.orderId);
  data.shipments.forEach((s: any) => Object.assign(s, { nextStatuses: shipping.nextStatusesOf(s), trackingUrl: shipping.trackingUrlOf(s.company?.trackingUrlTemplate, s.awb) }));
  const shipment = data.shipments.find((s: any) => s.purpose === "sale");
  data.shippingStatus = shipping.shippingStatusOf(data, data.items, shipment);
  data.assignBlocked = shipping.assignBlockedReason(data, data.items, shipment); // null: a shipping company can be assigned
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
  await writeAudit(req, "create", "Order", result.order.orderId, null, { number: result.order.number, replay: result.replay });
  return { status: result.replay ? 200 : 201, message: result.replay ? "Order already created" : `Order ${result.order.number} created`, data: result.order };
}));

// Sandbox payment capture (stands in for the gateway webhook until Razorpay keys exist, Q21).
router.post("/orders/:id/confirm-payment", requireMenu(ORDERS, "write"), handle(async (req) => {
  const order = await orders.confirmPayment(req.sequelize, req.params.id, req.body, await actorOf(req));
  await writeAudit(req, "confirm_payment", "Order", order.orderId, null, { paymentStatus: order.paymentStatus });
  return { message: "Payment recorded; order confirmed", data: order };
}));

router.post("/orders/:id/cancel", requireMenu(ORDERS, "write"), handle(async (req) => {
  const actor = await actorOf(req);
  need(String(req.body.reason || "").trim(), "Give a reason for the cancellation");
  const result = await orders.cancelUnits(req.sequelize, Number(req.params.id), ids(req.body.itemIds), { actorType: actor.type, actorId: actor.id, reason: req.body.reason });
  await writeAudit(req, "cancel_items", "Order", req.params.id, null, { itemIds: req.body.itemIds, reason: req.body.reason, refund: result.refund?.amount });
  return { message: `${result.cancelled} item(s) cancelled${result.refund ? `; refund of ₹${(Number(result.refund.amount) / 100).toFixed(2)} ${result.refund.status}` : ""}${result.shipmentCancelled ? "; shipment cancelled" : ""}`, data: result };
}));

router.post("/orders/:id/release", requireMenu(ORDERS, "write"), handle(async (req) => {
  const m = pod(req.sequelize);
  const itemIds = req.body.itemIds ? ids(req.body.itemIds) : (await m.OrderItem.findAll({ where: { orderId: req.params.id, status: "confirmed" }, attributes: ["orderItemId"], raw: true })).map((i) => i.orderItemId);
  const n = await ful.releaseToProduction(req.sequelize, itemIds, await actorOf(req));
  await writeAudit(req, "release_to_production", "Order", req.params.id, null, { itemIds });
  return { message: `${n} item(s) sent to production` };
}));

router.post("/orders/:id/notes", requireMenu(ORDERS, "read"), handle(async (req) => {
  const body = String(req.body.body || "").trim();
  need(body, "Write a note");
  const note = await pod(req.sequelize).OrderNote.create({ orderId: req.params.id, userId: req.user.userId, body: body.slice(0, 2000) });
  await writeAudit(req, "add_note", "Order", req.params.id, null, { note: note.body });
  return { status: 201, message: "Note added", data: note };
}));

// The order's one shipment: { shippingCompanyId, awb, shippingCharge (paise), shipmentDate, expectedDeliveryDate }.
router.post("/orders/:id/shipment", requireMenu(FULFIL, "write"), handle(async (req) => {
  const { shipment, company } = await shipping.assignShipment(req.sequelize, Number(req.params.id), req.body);
  await writeAudit(req, "assign_shipping_company", "Order", req.params.id, null, { shipmentId: shipment.shipmentId, company: company.name, awb: shipment.awb, shippingCharge: shipment.shippingCharge, shipmentDate: shipment.shipmentDate, eta: shipment.eta });
  return { status: 201, message: `${company.name} assigned, AWB ${shipment.awb}`, data: shipment };
}));

// Exchange replacements only.
router.post("/orders/:id/shipments", requireMenu(FULFIL, "write"), handle(async (req) => {
  const result = await ful.shipExchange(req.sequelize, Number(req.params.id), ids(req.body.itemIds), await actorOf(req));
  await writeAudit(req, "create_shipment", "Order", req.params.id, null, { shipmentId: result.shipment.shipmentId, awb: result.shipment.awb, invoice: result.invoice.number });
  return { status: 201, message: `Shipped with AWB ${result.shipment.awb}; invoice ${result.invoice.number}`, data: result };
}));

router.post("/orders/:id/returns", requireMenu(RETURNS, "write"), handle(async (req) => {
  const request = await ful.createReturn(req.sequelize, Number(req.params.id), req.body.items, await actorOf(req));
  await writeAudit(req, "create_return", "ReturnRequest", request.returnRequestId, null, { orderId: req.params.id, items: req.body.items });
  return { status: 201, message: "Return requested", data: request };
}));

router.get("/order-items/:id/exchange-options", requireMenu(RETURNS, "read"), handle(async (req) => ({ data: await ful.exchangeOptions(req.sequelize, req.params.id) })));

router.get("/order-items/:id/artwork", requireMenu(ORDERS, "read"), handle(async (req, res) => sendArtwork(req, res, Number(req.params.id) || 0)));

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
  const where: Record<string | symbol, any> = {};
  if (req.query.status) where.status = req.query.status;
  if (actor.printPartnerId) where.printPartnerId = actor.printPartnerId; // partners see only their own jobs
  const jobs = await m.PrintJob.findAll({
    where,
    include: [{ model: m.OrderItem, as: "orderItem", attributes: ["orderItemId", "orderId", "status", "designTitleSnap", "variantSnap", "printSpecId", "placementId", "flag"], include: [{ model: m.Order, as: "order", attributes: ["orderId", "number", "placedAt"] }] }, { model: m.PrintPartner, as: "partner", attributes: ["printPartnerId", "name"] }],
    order: [["queuedAt", "ASC"]],
    limit: 1000,
  });
  const details = await printDetails(m, jobs.map((j) => j.orderItemId));
  return { data: jobs.map((j) => ({ ...j.get({ plain: true }), print: printView(details.get(j.orderItemId)) })) };
}));

// The artwork of a job, full size. A print partner only gets their own jobs.
router.get("/print-jobs/:id/artwork", requireMenu(FULFIL, "read"), handle(async (req, res) => {
  const m = pod(req.sequelize);
  const actor = await actorOf(req);
  const job = await m.PrintJob.findOne({ where: { printJobId: req.params.id, ...(actor.printPartnerId ? { printPartnerId: actor.printPartnerId } : {}) }, attributes: ["printJobId", "orderItemId"] });
  need(job, "Print job not found", 404);
  return sendArtwork(req, res, job.orderItemId);
}));

router.put("/print-jobs/:id/status", requireMenu(FULFIL, "write"), handle(async (req) => {
  const result = await ful.updatePrintJob(req.sequelize, req.params.id, req.body.status, req.body, await actorOf(req));
  await writeAudit(req, "print_job_status", "PrintJob", req.params.id, null, { status: req.body.status, reprint: result.reprint?.printJobId });
  return { message: result.reprint ? `QC failed; reprint attempt ${result.reprint.attempt} queued` : `Job is now ${req.body.status}`, data: result };
}));

// Orders with packed units waiting to ship, with the ship-or-wait advice.
router.get("/ready-to-ship", requireMenu(FULFIL, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const packed = await m.OrderItem.findAll({ where: { status: "packed" }, attributes: ["orderId"], group: ["orderId"], raw: true });
  const rows = [];
  for (const { orderId } of packed) {
    const order = await m.Order.findByPk(orderId, { attributes: ["orderId", "number", "paymentMethod", "paymentStatus", "placedAt", "derivedStatus"], include: [{ model: m.OrderItem, as: "items", attributes: ["orderItemId", "status", "exchangeOfOrderItemId"] }, saleShipment(m)] });
    const [shipment = null] = order.shipments;
    rows.push({ ...order.get({ plain: true }), items: undefined, shipments: undefined, shipment, shippingStatus: shipping.shippingStatusOf(order, order.items, shipment), ...(await ful.shipmentAdvice(req.sequelize, orderId)) });
  }
  return { data: rows };
}));

router.get("/shipments", requireMenu(FULFIL, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const where: Record<string | symbol, any> = {};
  if (req.query.status) where.status = req.query.status;
  if (req.query.direction) where.direction = req.query.direction;
  const rows = await m.Shipment.findAll({ where, include: [{ model: m.Order, as: "order", attributes: ["orderId", "number", "paymentMethod"] }, { model: m.ShipmentItem, as: "items" }, { model: m.Invoice, as: "invoice", attributes: ["invoiceId", "number", "total"] }], order: [["shipmentId", "DESC"]], limit: 1000 });
  return { data: rows.map((s) => ({ ...s.get({ plain: true }), nextStatuses: shipping.nextStatusesOf(s) })) };
}));

// Active companies for the assign form; the full list is the Shipping Companies page.
router.get("/shipping-companies/options", requireMenu(FULFIL, "read"), handle(async (req) => ({ data: await pod(req.sequelize).ShippingCompany.findAll({ where: { isActive: true, isRemoved: false }, attributes: ["shippingCompanyId", "name"], order: [["name", "ASC"]] }) })));
router.use("/shipping-companies", adminCrud("ShippingCompany", {
  route: COMPANIES, label: "Shipping company", fields: ["name", "contactPhone", "contactEmail", "trackingUrlTemplate"], searchFields: ["name"], order: [["name", "ASC"]],
  validate: async (req, b, r) => {
    if ("name" in b || !r) {
      const name = String(b.name ?? "").trim();
      if (!name) return "Name is required";
      if (await pod(req.sequelize).ShippingCompany.count({ where: { name, isRemoved: false, ...(r ? { shippingCompanyId: { [Op.ne]: r.shippingCompanyId } } : {}) } })) return `${name} is already in the list`;
    }
    return shipping.trackingTemplateError(b.trackingUrlTemplate);
  },
}));

router.put("/shipments/:id", requireMenu(FULFIL, "write"), handle(async (req) => {
  const { shipment, before, after } = await shipping.updateShipmentDetails(req.sequelize, req.params.id, req.body);
  await writeAudit(req, "update_shipment", "Shipment", shipment.shipmentId, before, after);
  return { message: "Shipment details saved", data: shipment };
}));

router.put("/shipments/:id/status", requireMenu(FULFIL, "write"), handle(async (req) => {
  const result = await ful.updateShipmentStatus(req.sequelize, req.params.id, req.body.status, req.body, await actorOf(req));
  await writeAudit(req, "shipment_status", "Shipment", req.params.id, null, { status: req.body.status });
  return { message: `Shipment is now ${String(req.body.status).replaceAll("_", " ")}${result.invoice ? `; invoice ${result.invoice.number} issued` : ""}${result.creditNote ? "; credit note issued" : ""}${result.refund ? "; refund created" : ""}`, data: result };
}));

// ---- Returns & refunds ----

router.get("/returns", requireMenu(RETURNS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const rows = await m.ReturnRequest.findAll({
    where: req.query.status ? { status: req.query.status } : {},
    include: [{ model: m.Order, as: "order", attributes: ["orderId", "number", "paymentMethod"] }, { model: m.Customer, as: "customer", attributes: ["customerId", "name", "phone"] }, { model: m.ReturnItem, as: "items", include: [{ model: m.OrderItem, as: "orderItem", attributes: ["orderItemId", "designTitleSnap", "variantSnap", "netPaid", "status"] }] }],
    order: [["returnRequestId", "DESC"]],
    limit: 1000,
  });
  return { data: rows };
}));

router.post("/returns/:id/decision", requireMenu(RETURNS, "write"), handle(async (req) => {
  const request = await ful.decideReturn(req.sequelize, req.params.id, req.body.decision, req.body.note, await actorOf(req));
  await writeAudit(req, `return_${req.body.decision}`, "ReturnRequest", request.returnRequestId, null, { status: request.status, note: req.body.note });
  return { message: req.body.decision === "approve" ? "Approved; reverse pickup scheduled" : "Return rejected", data: request };
}));

router.post("/returns/:id/picked", requireMenu(RETURNS, "write"), handle(async (req) => {
  const request = await ful.markReturnPicked(req.sequelize, req.params.id, await actorOf(req));
  await writeAudit(req, "return_picked", "ReturnRequest", request.returnRequestId, null, { status: request.status });
  return { message: "Marked as picked up; ready for QC", data: request };
}));

router.post("/returns/:id/items/:itemId/qc", requireMenu(RETURNS, "write"), handle(async (req) => {
  const result = await ful.qcReturnItem(req.sequelize, req.params.id, req.params.itemId, req.body, await actorOf(req));
  await writeAudit(req, "return_qc", "ReturnItem", req.params.itemId, null, { result: req.body.result, outcome: req.body.outcome, refund: result.refund?.refundId, creditNote: result.creditNote?.number, replacement: result.replacement?.orderItemId });
  const parts = [req.body.result === "fail" ? "QC failed; item goes back to the customer" : "QC passed"];
  if (result.creditNote) parts.push(`credit note ${result.creditNote.number || "issued"}`);
  if (result.refund) parts.push(`refund ₹${(Number(result.refund.amount) / 100).toFixed(2)} ${result.refund.status}`);
  if (result.replacement) parts.push(`replacement item ${result.replacement.orderItemId} created`);
  return { message: parts.join("; "), data: result };
}));

router.get("/refunds", requireMenu(RETURNS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const rows = await m.Refund.findAll({ where: req.query.status ? { status: req.query.status } : {}, attributes: { exclude: ["bankDetailsEnc"] }, include: [{ model: m.RefundItem, as: "items" }], order: [["refundId", "DESC"]], limit: 1000 });
  const orderIds = [...new Set(rows.map((r) => r.orderId))];
  const numbers = Object.fromEntries((await m.Order.findAll({ where: { orderId: orderIds }, attributes: ["orderId", "number", "paymentMethod"], raw: true })).map((o) => [o.orderId, o]));
  return { data: rows.map((r) => ({ ...r.get({ plain: true }), order: numbers[r.orderId] })) };
}));

// Finance/Ops mark a COD bank/UPI refund as paid (Owner, Ops, Finance per doc 05 §5.8 via the Returns menu).
router.post("/refunds/:id/processed", requireMenu(RETURNS, "write"), handle(async (req) => {
  const refund = await ful.markRefundProcessed(req.sequelize, req.params.id, req.body.reference, await actorOf(req));
  await writeAudit(req, "refund_processed", "Refund", refund.refundId, null, { reference: req.body.reference });
  return { message: "Refund marked as paid", data: refund };
}));

export default router;
