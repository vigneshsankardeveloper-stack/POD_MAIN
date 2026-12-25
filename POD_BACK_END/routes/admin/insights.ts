// Admin → page charts ("insights") for Orders, Fulfilment, Returns and Wishlists. Each endpoint takes ?from=YYYY-MM-DD&to=YYYY-MM-DD
// and returns the same shape, so one panel in the admin draws any of them:
//   { scope, stats: Stat[], charts: Chart[] }
// Money is in paise. Charts list rows largest first (or in pipeline order for stages), folding a long tail into "Other".
import type { Req } from "../../types";
import express from "express";
import { Op } from "sequelize";
import { authenticateToken, requireMenu } from "../../middlewares/verification";
import { pod } from "../../models/pod";
import { handle } from "../../services/platform";

const router = express.Router();
router.use("/order-insights", authenticateToken());
router.use("/fulfilment-insights", authenticateToken());
router.use("/return-insights", authenticateToken());
router.use("/dashboard-insights", authenticateToken());
router.use("/wishlist-insights", authenticateToken());

interface Stat { label: string; value: number | null; format: "count" | "money" | "percent"; note?: string }
interface ChartRow { label: string; value: number; money: number; other?: boolean }
interface Chart { id: string; title: string; note?: string; form: "split" | "bars" | "time"; unit: string; moneyLabel: string | null; rows: ChartRow[]; total: number; empty: string }
type Tally = Record<string, { value: number; money: number }>;

const SOLD = ["confirmed", "in_production", "packed", "shipped", "out_for_delivery", "delivered", "completed", "return_requested", "return_rejected", "return_picked", "exchanged"];
const STATES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan",
  "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura",
  "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu",
  "34": "Puducherry", "35": "Andaman & Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};
const stateName = (code: string) => STATES[code] || (code ? `State ${code}` : "Unknown");
const METHODS = [{ key: "online", label: "Online" }, { key: "cod", label: "Cash on delivery" }];

const range = (req: Req) => {
  const to = req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : new Date();
  const from = req.query.from ? new Date(`${req.query.from}T00:00:00Z`) : new Date(to.getTime() - 29 * 86400000);
  return { [Op.between]: [from, to] };
};
const add = (tally: Tally, label: string, value = 1, money = 0) => {
  const row = (tally[label] ||= { value: 0, money: 0 });
  row.value += value;
  row.money += money;
};
// Largest first; past `keep` rows the rest fold into one "Other" row.
const ranked = (tally: Tally, keep = 8, other = "Other"): ChartRow[] => {
  const rows = Object.entries(tally).map(([label, v]) => ({ label, ...v })).sort((a, b) => b.value - a.value || b.money - a.money);
  if (rows.length <= keep + 1) return rows;
  const rest = rows.slice(keep);
  return [...rows.slice(0, keep), { label: `${other} (${rest.length})`, value: rest.reduce((s, r) => s + r.value, 0), money: rest.reduce((s, r) => s + r.money, 0), other: true }];
};
// Stages keep their pipeline order, including the empty ones.
const ordered = (tally: Tally, stages: { key: string; label: string }[]): ChartRow[] => stages.map((s) => ({ label: s.label, value: tally[s.key]?.value || 0, money: tally[s.key]?.money || 0 }));
const sum = (rows: ChartRow[]) => rows.reduce((s, r) => s + r.value, 0);
const pctBp = (part: number, whole: number) => (whole ? Math.round((part * 10000) / whole) : null);
const chart = (c: Omit<Chart, "total"> & { total?: number }): Chart => ({ ...c, total: c.total ?? sum(c.rows) });
const productOf = (item: any) => item?.variantSnap?.productType || "Unknown";

// ---- Orders ----
const COD_STAGES = [
  { key: "not_shipped", label: "Not shipped yet", statuses: ["pending_payment", "confirmed", "in_production", "packed"] },
  { key: "on_the_way", label: "On the way", statuses: ["partially_shipped", "shipped", "out_for_delivery"] },
  { key: "delivered", label: "Delivered", statuses: ["delivered", "completed", "exchanged", "return_requested", "return_picked", "return_rejected", "refunded"] },
  { key: "rto", label: "Returned to us (RTO)", statuses: ["rto", "rto_received"] },
  { key: "cancelled", label: "Cancelled", statuses: ["cancelled", "expired"] },
];
const ACTORS = [{ key: "customer", label: "Customer" }, { key: "staff", label: "Staff" }, { key: "partner", label: "Print partner" }, { key: "system", label: "System (automatic)" }];

const orderInsights = async (req: Req) => {
  const m = pod(req.sequelize);
  const orders = await m.Order.findAll({
    where: { placedAt: range(req), paymentStatus: { [Op.in]: ["paid", "cod"] } },
    attributes: ["orderId", "paymentMethod", "derivedStatus", "grandTotal", "shipStateCode"],
    include: [{ model: m.OrderItem, as: "items", attributes: ["orderItemId", "status", "netPaid", "designTitleSnap", "variantSnap"] }],
  });
  const methods: Tally = {}, products: Tally = {}, designs: Tally = {}, states: Tally = {}, cod: Tally = {}, reasons: Tally = {}, actors: Tally = {};
  let revenue = 0, fully = 0, partly = 0;
  const itemValue = new Map<number, number>();
  for (const o of orders) {
    const total = Number(o.grandTotal);
    const method = o.paymentMethod === "cod" ? "cod" : "online";
    const status = String(o.derivedStatus || "");
    revenue += total;
    add(methods, method, 1, total);
    add(states, stateName(o.shipStateCode), 1, total);
    if (status === "cancelled") fully += 1;
    else if (status.includes("partially_cancelled")) partly += 1;
    if (method === "cod") add(cod, COD_STAGES.find((c) => c.statuses.includes(status.split("+")[0]))?.key || "not_shipped", 1, total);
    for (const i of o.items) {
      itemValue.set(i.orderItemId, Number(i.netPaid));
      if (!SOLD.includes(i.status)) continue;
      add(products, productOf(i), 1, Number(i.netPaid));
      add(designs, i.designTitleSnap, 1, Number(i.netPaid));
    }
  }
  // Each cancelled unit of these orders, with why and who (the latest cancel event per unit).
  const events = itemValue.size ? await m.OrderItemEvent.findAll({ where: { orderItemId: [...itemValue.keys()], toStatus: "cancelled" }, attributes: ["orderItemId", "actorType", "reason", "at"], order: [["at", "ASC"]], raw: true }) : [];
  const lastCancel = new Map(events.map((e) => [e.orderItemId, e]));
  for (const [itemId, e] of lastCancel) {
    const value = itemValue.get(itemId) || 0;
    add(reasons, String(e.reason || "").trim() || "No reason given", 1, value);
    add(actors, ACTORS.some((a) => a.key === e.actorType) ? e.actorType : "system", 1, value);
  }
  const codRows = ordered(cod, COD_STAGES);
  const settled = (cod.delivered?.value || 0) + (cod.rto?.value || 0);
  return {
    data: {
      scope: "Paid and cash-on-delivery orders placed in these dates.",
      stats: [
        { label: "Orders", value: orders.length, format: "count" },
        { label: "Order value", value: revenue, format: "money" },
        { label: "Average order", value: orders.length ? Math.round(revenue / orders.length) : null, format: "money" },
        { label: "Cancelled orders", value: fully + partly, format: "count", note: orders.length ? `${Math.round(((fully + partly) / orders.length) * 100)}% of orders · ${fully} fully, ${partly} partly` : undefined },
        { label: "COD returned (RTO)", value: pctBp(cod.rto?.value || 0, settled), format: "percent", note: settled ? `of ${settled} delivered or returned` : "No COD order has finished yet" },
      ] satisfies Stat[],
      charts: [
        chart({ id: "methods", title: "Payment methods", form: "split", unit: "order", moneyLabel: "Order value", rows: ordered(methods, METHODS), empty: "No orders in these dates." }),
        chart({ id: "cod", title: "Cash on delivery: where orders stand", note: `${sum(codRows)} COD orders`, form: "bars", unit: "order", moneyLabel: "Order value", rows: codRows, empty: "No COD orders in these dates." }),
        chart({ id: "cancel-reasons", title: "Cancellations: reasons", note: "Cancelled units, by the reason given", form: "bars", unit: "unit", moneyLabel: "Value cancelled", rows: ranked(reasons, 8, "Other reasons"), empty: "Nothing was cancelled from these orders." }),
        chart({ id: "cancel-who", title: "Cancellations: who cancelled", note: "Cancelled units", form: "bars", unit: "unit", moneyLabel: "Value cancelled", rows: ordered(actors, ACTORS), empty: "Nothing was cancelled from these orders." }),
        chart({ id: "products", title: "Products", note: "Units sold by product type", form: "bars", unit: "unit", moneyLabel: "Net sales", rows: ranked(products, 8, "Other products"), empty: "No units sold in these dates." }),
        chart({ id: "designs", title: "Designs", note: "Units sold by design, top 8", form: "bars", unit: "unit", moneyLabel: "Net sales", rows: ranked(designs, 8, "Other designs"), empty: "No units sold in these dates." }),
        chart({ id: "locations", title: "Locations", note: "Orders by delivery state, top 8", form: "bars", unit: "order", moneyLabel: "Order value", rows: ranked(states, 8, "Other states"), empty: "No orders in these dates." }),
      ],
    },
  };
};
router.get("/order-insights", requireMenu("/orders", "read"), handle(orderInsights));

// ---- Fulfilment ----
const SHIPMENT_STAGES = [
  { key: "created", label: "Created" }, { key: "ready_for_pickup", label: "Ready for pickup" }, { key: "shipped", label: "Shipped" },
  { key: "out_for_delivery", label: "Out for delivery" }, { key: "failed_delivery", label: "Delivery failed" }, { key: "delivered", label: "Delivered" },
  { key: "returned", label: "Returned to us (RTO)" }, { key: "cancelled", label: "Cancelled" },
];
const PRINT_STAGES = [{ key: "queued", label: "Queued" }, { key: "printing", label: "Printing" }, { key: "qc_pass", label: "QC passed" }, { key: "qc_fail", label: "QC failed" }, { key: "packed", label: "Packed" }];

const fulfilmentInsights = async (req: Req) => {
  const m = pod(req.sequelize);
  const when = range(req);
  const shipments = await m.Shipment.findAll({
    where: { purpose: "sale", createdAt: when },
    attributes: ["shipmentId", "status", "courier", "shippingCharge", "createdAt"],
    include: [{ model: m.Order, as: "order", attributes: ["paymentMethod", "shipStateCode", "grandTotal", "placedAt"] }, { model: m.ShipmentItem, as: "items", attributes: ["orderItemId"] }],
  });
  const itemIds = shipments.flatMap((s) => s.items.map((i: any) => i.orderItemId));
  const items = itemIds.length ? await m.OrderItem.findAll({ where: { orderItemId: itemIds }, attributes: ["orderItemId", "netPaid", "designTitleSnap", "variantSnap"], raw: true }) : [];
  const jobs = await m.PrintJob.findAll({ where: { queuedAt: when }, attributes: ["status", "qcNotes"], raw: true });

  const stages: Tally = {}, companies: Tally = {}, methods: Tally = {}, states: Tally = {}, products: Tally = {}, designs: Tally = {}, print: Tally = {};
  let shippingCost = 0, daysToShip = 0;
  for (const s of shipments) {
    const total = Number(s.order?.grandTotal || 0);
    add(stages, s.status, 1, total);
    add(companies, s.courier || "Not assigned", 1, Number(s.shippingCharge || 0));
    add(methods, s.order?.paymentMethod === "cod" ? "cod" : "online", 1, total);
    add(states, stateName(s.order?.shipStateCode), 1, total);
    shippingCost += Number(s.shippingCharge || 0);
    if (s.order?.placedAt) daysToShip += (s.createdAt.getTime() - new Date(s.order.placedAt).getTime()) / 86400000;
  }
  for (const i of items) {
    add(products, productOf(i), 1, Number(i.netPaid));
    add(designs, i.designTitleSnap, 1, Number(i.netPaid));
  }
  for (const j of jobs) if (j.qcNotes !== "cancelled") add(print, j.status);
  const delivered = stages.delivered?.value || 0;
  const returned = stages.returned?.value || 0;
  const qcDone = (print.qc_pass?.value || 0) + (print.qc_fail?.value || 0) + (print.packed?.value || 0);
  return {
    data: {
      scope: "Sale shipments created, and print jobs queued, in these dates.",
      stats: [
        { label: "Shipments", value: shipments.length, format: "count" },
        { label: "Delivered", value: delivered, format: "count", note: shipments.length ? `${Math.round((delivered / shipments.length) * 100)}% of shipments` : undefined },
        { label: "Returned to us (RTO)", value: pctBp(returned, delivered + returned), format: "percent", note: delivered + returned ? `of ${delivered + returned} delivered or returned` : "No shipment has finished yet" },
        { label: "Days from order to shipment", value: shipments.length ? Math.round((daysToShip / shipments.length) * 10) / 10 : null, format: "count", note: "Average" },
        { label: "Shipping cost", value: shippingCost, format: "money", note: "What the companies charge you" },
        { label: "QC failed", value: pctBp(print.qc_fail?.value || 0, qcDone), format: "percent", note: qcDone ? `of ${qcDone} print jobs checked` : "No print job checked yet" },
      ] satisfies Stat[],
      charts: [
        chart({ id: "stages", title: "Shipments: where they stand", form: "bars", unit: "shipment", moneyLabel: "Order value", rows: ordered(stages, SHIPMENT_STAGES), empty: "No shipments in these dates." }),
        chart({ id: "methods", title: "Payment methods", note: "Shipments by how the order was paid", form: "split", unit: "shipment", moneyLabel: "Order value", rows: ordered(methods, METHODS), empty: "No shipments in these dates." }),
        chart({ id: "companies", title: "Shipping companies", form: "bars", unit: "shipment", moneyLabel: "Shipping cost", rows: ranked(companies, 8, "Other companies"), empty: "No shipments in these dates." }),
        chart({ id: "print", title: "Print jobs", note: "Jobs queued in these dates, by stage", form: "bars", unit: "job", moneyLabel: null, rows: ordered(print, PRINT_STAGES), empty: "No print jobs in these dates." }),
        chart({ id: "products", title: "Products", note: "Units shipped by product type", form: "bars", unit: "unit", moneyLabel: "Net sales", rows: ranked(products, 8, "Other products"), empty: "No units shipped in these dates." }),
        chart({ id: "designs", title: "Designs", note: "Units shipped by design, top 8", form: "bars", unit: "unit", moneyLabel: "Net sales", rows: ranked(designs, 8, "Other designs"), empty: "No units shipped in these dates." }),
        chart({ id: "locations", title: "Locations", note: "Shipments by delivery state, top 8", form: "bars", unit: "shipment", moneyLabel: "Order value", rows: ranked(states, 8, "Other states"), empty: "No shipments in these dates." }),
      ],
    },
  };
};
router.get("/fulfilment-insights", requireMenu("/fulfilment", "read"), handle(fulfilmentInsights));

// ---- Returns ----
const REASONS: Record<string, string> = { defect: "Defect", wrong_item: "Wrong item", wrong_size: "Wrong size", size_exchange: "Size exchange" };
const RETURN_STAGES = [
  { key: "requested", label: "Requested" }, { key: "approved", label: "Approved" }, { key: "pickup_scheduled", label: "Pickup scheduled" },
  { key: "picked", label: "Picked up" }, { key: "closed", label: "Closed" }, { key: "rejected", label: "Rejected" },
];
const OUTCOMES = [{ key: "refund", label: "Refund" }, { key: "exchange", label: "Exchange" }, { key: "rejected", label: "Rejected" }, { key: "pending", label: "Not decided yet" }];
const REFUND_STAGES = [{ key: "pending", label: "Pending" }, { key: "processed", label: "Paid" }, { key: "failed", label: "Failed" }];

const returnInsights = async (req: Req) => {
  const m = pod(req.sequelize);
  const when = range(req);
  const requests = await m.ReturnRequest.findAll({
    where: { createdAt: when },
    attributes: ["returnRequestId", "status"],
    include: [
      { model: m.Order, as: "order", attributes: ["paymentMethod", "shipStateCode"] },
      { model: m.ReturnItem, as: "items", attributes: ["reason", "outcome"], include: [{ model: m.OrderItem, as: "orderItem", attributes: ["netPaid", "designTitleSnap", "variantSnap"] }] },
    ],
  });
  const refunds = await m.Refund.findAll({ where: { createdAt: when }, attributes: ["status", "amount"], raw: true });

  const reasons: Tally = {}, stages: Tally = {}, outcomes: Tally = {}, methods: Tally = {}, states: Tally = {}, products: Tally = {}, designs: Tally = {}, refundStages: Tally = {};
  let units = 0, value = 0;
  for (const r of requests) {
    const requestValue = r.items.reduce((s: number, i: any) => s + Number(i.orderItem?.netPaid || 0), 0);
    add(stages, r.status, 1, requestValue);
    add(methods, r.order?.paymentMethod === "cod" ? "cod" : "online", 1, requestValue);
    add(states, stateName(r.order?.shipStateCode), 1, requestValue);
    for (const i of r.items) {
      const v = Number(i.orderItem?.netPaid || 0);
      units += 1;
      value += v;
      add(reasons, REASONS[i.reason] || i.reason, 1, v);
      add(outcomes, OUTCOMES.some((o) => o.key === i.outcome) ? i.outcome : "pending", 1, v);
      add(products, productOf(i.orderItem), 1, v);
      add(designs, i.orderItem?.designTitleSnap || "Unknown", 1, v);
    }
  }
  for (const f of refunds) add(refundStages, f.status, 1, Number(f.amount));
  return {
    data: {
      scope: "Return requests and refunds created in these dates.",
      stats: [
        { label: "Return requests", value: requests.length, format: "count" },
        { label: "Units returned", value: units, format: "count" },
        { label: "Value of returned units", value, format: "money" },
        { label: "Refunds paid", value: refundStages.processed?.money || 0, format: "money", note: `${refundStages.processed?.value || 0} refunds` },
        { label: "Refunds pending", value: refundStages.pending?.value || 0, format: "count", note: refundStages.pending ? `${(refundStages.pending.money / 100).toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 })} to pay` : undefined },
      ] satisfies Stat[],
      charts: [
        chart({ id: "reasons", title: "Reasons", note: "Returned units, by reason", form: "bars", unit: "unit", moneyLabel: "Value", rows: ranked(reasons), empty: "No returns in these dates." }),
        chart({ id: "stages", title: "Returns: where they stand", form: "bars", unit: "request", moneyLabel: "Value", rows: ordered(stages, RETURN_STAGES), empty: "No returns in these dates." }),
        chart({ id: "outcomes", title: "Outcome", note: "Returned units, by what the customer gets", form: "bars", unit: "unit", moneyLabel: "Value", rows: ordered(outcomes, OUTCOMES), empty: "No returns in these dates." }),
        chart({ id: "methods", title: "Payment methods", note: "Return requests by how the order was paid", form: "split", unit: "request", moneyLabel: "Value", rows: ordered(methods, METHODS), empty: "No returns in these dates." }),
        chart({ id: "refunds", title: "Refunds", form: "bars", unit: "refund", moneyLabel: "Amount", rows: ordered(refundStages, REFUND_STAGES), empty: "No refunds in these dates." }),
        chart({ id: "products", title: "Products", note: "Returned units by product type", form: "bars", unit: "unit", moneyLabel: "Value", rows: ranked(products, 8, "Other products"), empty: "No returns in these dates." }),
        chart({ id: "designs", title: "Designs", note: "Returned units by design, top 8", form: "bars", unit: "unit", moneyLabel: "Value", rows: ranked(designs, 8, "Other designs"), empty: "No returns in these dates." }),
        chart({ id: "locations", title: "Locations", note: "Return requests by delivery state, top 8", form: "bars", unit: "request", moneyLabel: "Value", rows: ranked(states, 8, "Other states"), empty: "No returns in these dates." }),
      ],
    },
  };
};
router.get("/return-insights", requireMenu("/returns", "read"), handle(returnInsights));

// ---- Dashboard: orders by day, plus a selection of the page charts above, for the dashboard's dates ----
const DAY = 86400000;
router.get("/dashboard-insights", requireMenu("/dashboard", "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const when = range(req);
  const [from, to] = when[Op.between] as Date[];
  const orders = await m.Order.findAll({ where: { placedAt: when, paymentStatus: { [Op.in]: ["paid", "cod"] } }, attributes: ["placedAt", "grandTotal"], raw: true });
  const days: Tally = {};
  for (let t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()); t <= to.getTime(); t += DAY) days[new Date(t).toISOString().slice(0, 10)] = { value: 0, money: 0 };
  for (const o of orders) add(days, new Date(o.placedAt).toISOString().slice(0, 10), 1, Number(o.grandTotal));
  const byDay: ChartRow[] = Object.entries(days).sort(([a], [b]) => a.localeCompare(b)).map(([label, v]) => ({ label, ...v }));
  const [o, f, r] = await Promise.all([orderInsights(req), fulfilmentInsights(req), returnInsights(req)]);
  const pick = (charts: Chart[], id: string, title?: string) => { const c = charts.find((x) => x.id === id) as Chart; return title ? { ...c, id: `${c.id}-${title}`, title } : c; };
  return {
    data: {
      scope: "Paid and cash-on-delivery orders placed in these dates; shipments and returns created in them.",
      stats: [],
      charts: [
        { id: "by-day", title: "Orders by day", note: "Hover a day for its order value", form: "time", unit: "order", moneyLabel: "Order value", rows: byDay, total: orders.length, empty: "No orders in these dates." },
        pick(o.data.charts, "methods"),
        pick(o.data.charts, "products"),
        pick(o.data.charts, "designs"),
        pick(o.data.charts, "locations"),
        pick(o.data.charts, "cod"),
        pick(f.data.charts, "stages"),
        { ...pick(r.data.charts, "reasons"), title: "Returns: reasons" },
      ],
    },
  };
}));

// ---- Wishlists: adds and removes by day, what gets saved, and who saves ----
router.get("/wishlist-insights", requireMenu("/wishlist-tracking", "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const when = range(req);
  const [from, to] = when[Op.between] as Date[];
  const events = await m.StoreEvent.findAll({
    where: { at: when, action: ["wishlist_add", "wishlist_remove"] },
    attributes: ["storeVisitorId", "action", "listingId", "at"],
    include: [{ model: m.Listing, as: "listing", attributes: ["listingId"], required: false, include: [{ model: m.Design, as: "design", attributes: ["title"] }, { model: m.ProductType, as: "productType", attributes: ["name"] }] }],
  });
  const days: Tally = {};
  for (let t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()); t <= to.getTime(); t += DAY) days[new Date(t).toISOString().slice(0, 10)] = { value: 0, money: 0 };
  const moves: Tally = {};
  const designs: Tally = {};
  const products: Tally = {};
  const savers = new Set<string>();
  let adds = 0;
  let removes = 0;
  for (const e of events as any[]) {
    if (e.action === "wishlist_remove") { removes += 1; add(moves, "removed"); continue; }
    adds += 1;
    add(moves, "added");
    savers.add(e.storeVisitorId);
    add(days, new Date(e.at).toISOString().slice(0, 10));
    add(designs, e.listing?.design?.title || (e.listingId ? `#${e.listingId}` : "Unknown"));
    add(products, e.listing?.productType?.name || "Unknown");
  }
  const byDay: ChartRow[] = Object.entries(days).sort(([a], [b]) => a.localeCompare(b)).map(([label, v]) => ({ label, ...v }));
  return {
    data: {
      scope: "Wishlist adds and removes made in these dates.",
      stats: [
        { label: "Saved", value: adds, format: "count" },
        { label: "Removed", value: removes, format: "count" },
        { label: "Visitors who saved", value: savers.size, format: "count" },
        { label: "Kept", value: pctBp(Math.max(adds - removes, 0), adds), format: "percent", note: "Saves not removed again in these dates" },
      ],
      charts: [
        { id: "by-day", title: "Saves by day", form: "time", unit: "save", moneyLabel: null, rows: byDay, total: adds, empty: "Nothing was saved in these dates." },
        chart({ id: "moves", title: "Saved vs removed", form: "split", unit: "change", moneyLabel: null, rows: ordered(moves, [{ key: "added", label: "Saved" }, { key: "removed", label: "Removed" }]), empty: "No wishlist changes in these dates." }),
        chart({ id: "designs", title: "Most wished designs", note: "Saves by design, top 8", form: "bars", unit: "save", moneyLabel: null, rows: ranked(designs, 8, "Other designs"), empty: "Nothing was saved in these dates." }),
        chart({ id: "products", title: "Product types", note: "Saves by product type", form: "bars", unit: "save", moneyLabel: null, rows: ranked(products, 8, "Other products"), empty: "Nothing was saved in these dates." }),
      ],
    },
  };
}));

export default router;
