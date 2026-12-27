// Admin → Dashboard and Reports (doc 02 D1/D12; doc 03 F-56, F-83). All figures come from the database.
// Add ?format=csv to any report for a CSV download.
import type { Response } from "express";
import type { Req } from "../../types";
import express from "express";
import { Op } from "sequelize";
import { authenticateToken, requireMenu } from "../../middlewares/verification";
import { pod } from "../../models/pod";
import { productCards } from "../store";
import { handle } from "../../services/platform";
import { grossMargin } from "../../services/money";

const router = express.Router();
router.use(authenticateToken());
const SOLD = ["confirmed", "in_production", "packed", "shipped", "out_for_delivery", "delivered", "completed", "return_requested", "return_rejected", "return_picked", "exchanged"];

const range = (req: Req) => {
  const to = req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : new Date();
  const from = req.query.from ? new Date(`${req.query.from}T00:00:00Z`) : new Date(to.getTime() - 29 * 86400000);
  return { from, to };
};

const sendReport = (req: Req, res: Response, columns: any, rows: any, name: string) => {
  if (req.query.format !== "csv") return { data: { columns, rows } };
  const escape = (v: any) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const csv = [columns.map((c: any) => escape(c.label)).join(","), ...rows.map((r: any) => columns.map((c: any) => escape(r[c.key])).join(","))].join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
  return null;
};

const rupees = (paise: number) => Math.round(Number(paise || 0)) / 100;

router.get("/dashboard", requireMenu("/dashboard", "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const { from, to } = range(req);
  const orders = await m.Order.findAll({ where: { placedAt: { [Op.between]: [from, to] }, paymentStatus: { [Op.in]: ["paid", "cod"] } }, include: [{ model: m.OrderItem, as: "items", attributes: ["status", "netPaid", "designTitleSnap", "variantSnap", "listingId"] }] });
  const revenue = orders.reduce((s, o) => s + o.items.filter((i: any) => SOLD.includes(i.status)).reduce((a: number, i: any) => a + Number(i.netPaid), 0), 0);
  const byDay: Record<string, number> = {};
  const topDesigns: Record<string, number> = {};
  const topProducts: Record<string, number> = {};
  const sold: Record<string, number> = {}; // listing id -> units
  orders.forEach((o) => {
    const day = o.placedAt.toISOString().slice(0, 10);
    byDay[day] = (byDay[day] || 0) + 1;
    o.items.filter((i: any) => SOLD.includes(i.status)).forEach((i: any) => {
      topDesigns[i.designTitleSnap] = (topDesigns[i.designTitleSnap] || 0) + 1;
      topProducts[i.variantSnap.productType] = (topProducts[i.variantSnap.productType] || 0) + 1;
      sold[i.listingId] = (sold[i.listingId] || 0) + 1;
    });
  });
  const top = (map: Record<string, number>) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, units]) => ({ name, units }));
  const best = Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const buyers = [...new Set(orders.map((o) => o.customerId).filter(Boolean))];
  const [cards, newCustomers, history, skus] = await Promise.all([
    best.length ? productCards(m, { ids: best.map(([id]) => id).join(",") }) : [],
    m.Customer.count({ where: { createdAt: { [Op.between]: [from, to] } } }),
    // Every paid order these buyers had placed by the end of the dates: two or more makes a repeat customer.
    buyers.length ? m.Order.findAll({ where: { customerId: buyers, placedAt: { [Op.lte]: to }, paymentStatus: { [Op.in]: ["paid", "cod"] } }, attributes: ["customerId"], raw: true }) : [],
    m.Sku.findAll({ where: { isRemoved: false, isActive: true }, attributes: ["stockStatus"], include: [{ model: m.ProductStyle, as: "style", required: true, where: { isRemoved: false }, attributes: ["productStyleId"], include: [{ model: m.ProductType, as: "productType", required: true, where: { isRemoved: false }, attributes: ["name"] }] }] }),
  ]);
  const bestSellers = best.map(([id, units]) => {
    const card = cards.find((c) => c.listingId === Number(id)); // missing when the product is no longer on sale
    return card && { listingId: card.listingId, title: card.title, productType: card.productType.name, price: card.price, units, mockupImage: card.mockupImage, baseImage: card.baseImage, printBox: card.printBox, image: card.image };
  }).filter(Boolean);
  const placed: Record<string, number> = {};
  for (const o of history as any[]) placed[o.customerId] = (placed[o.customerId] || 0) + 1;
  const stock: Record<string, { in_stock: number; low: number; out: number }> = {};
  for (const s of skus as any[]) (stock[s.style.productType.name] ||= { in_stock: 0, low: 0, out: 0 })[s.stockStatus as "in_stock" | "low" | "out"] += 1;
  const [backlog, stockOuts, flagged, pendingReturns, pendingRefunds, rto] = await Promise.all([
    m.OrderItem.count({ where: { status: { [Op.in]: ["confirmed", "in_production", "packed"] } } }),
    m.Sku.count({ where: { stockStatus: "out", isRemoved: false } }),
    m.OrderItem.count({ where: { flag: "stock_out" } }),
    m.ReturnRequest.count({ where: { status: { [Op.in]: ["requested", "approved", "pickup_scheduled", "picked"] } } }),
    m.Refund.count({ where: { status: "pending" } }),
    m.RtoStat.findAll({ where: { keyType: "phone" }, raw: true }),
  ]);
  const settled = rto.reduce((s, r) => s + r.orders, 0);
  return {
    data: {
      from, to,
      revenue,
      orders: orders.length,
      aov: orders.length ? Math.round(revenue / orders.length) : 0,
      conversion: null, // needs storefront session analytics (N-08)
      ordersByDay: Object.entries(byDay).sort().map(([day, count]) => ({ day, count })),
      topDesigns: top(topDesigns),
      topProducts: top(topProducts),
      bestSellers,
      newCustomers,
      buyers: buyers.length,
      repeatRateBp: buyers.length ? Math.round((buyers.filter((id) => placed[id] > 1).length * 10000) / buyers.length) : null,
      stock: Object.entries(stock).map(([name, s]) => ({ name, ...s })),
      productionBacklog: backlog,
      stockOuts,
      stockOutUnits: flagged,
      pendingReturns,
      pendingRefunds,
      rtoRateBp: settled ? Math.round((rto.reduce((s, r) => s + r.rto, 0) * 10000) / settled) : 0,
    },
  };
}));

// Each report has its own page under the Reports group, and that page's menu grants access to it.
// Orders, Invoices, Sales and GST have a page each; the rest share More Reports (a picker).
const REPORT_MENUS: Record<string, string> = { orders: "/reports/orders", invoices: "/reports/invoices", sales: "/reports/sales", gst: "/reports/gst" };
const MORE_REPORTS = "/reports/more";
const MORE_LIST = {
  margin: "Gross margin by design and product",
  coupons: "Coupon usage",
  returns: "Returns",
  rto: "RTO by pincode",
  searches: "Zero-result searches",
  designs: "Design analytics",
};
const requireReport = (req: Req, res: Response, next: any) => requireMenu(REPORT_MENUS[req.params.report] || MORE_REPORTS, "read")(req, res, next);
router.get("/reports", requireMenu(MORE_REPORTS, "read"), handle(async () => ({ data: Object.entries(MORE_LIST).map(([id, name]) => ({ id, name })) })));

router.get("/reports/:report", requireReport, handle(async (req, res) => {
  const m = pod(req.sequelize);
  const { from, to } = range(req);
  const report = req.params.report;
  const placed = { placedAt: { [Op.between]: [from, to] }, paymentStatus: { [Op.in]: ["paid", "cod"] } };

  if (report === "orders") {
    const orders = await m.Order.findAll({
      where: { placedAt: { [Op.between]: [from, to] } },
      include: [{ model: m.Customer, as: "customer", attributes: ["name"] }, { model: m.OrderItem, as: "items", attributes: ["orderItemId"] }],
      order: [["placedAt", "ASC"]],
    });
    const rows = orders.map((o) => ({
      number: o.number, date: o.placedAt.toISOString().slice(0, 10), customer: o.customer?.name || o.shippingAddress?.name || "", phone: o.verifiedPhone,
      units: o.items.length, paymentMethod: o.paymentMethod === "cod" ? "COD" : "Online", paymentStatus: o.paymentStatus, status: o.derivedStatus,
      subtotal: rupees(o.subtotal), discount: rupees(o.discount), shipping: rupees(o.shippingFee), cod: rupees(o.codFee), total: rupees(o.grandTotal),
    }));
    return sendReport(req, res, [{ key: "number", label: "Order" }, { key: "date", label: "Date" }, { key: "customer", label: "Customer" }, { key: "phone", label: "Phone" }, { key: "units", label: "Units" }, { key: "paymentMethod", label: "Payment" }, { key: "paymentStatus", label: "Payment status" }, { key: "status", label: "Order status" }, { key: "subtotal", label: "Subtotal ₹" }, { key: "discount", label: "Discount ₹" }, { key: "shipping", label: "Shipping ₹" }, { key: "cod", label: "COD fee ₹" }, { key: "total", label: "Total ₹" }], rows, "orders");
  }

  if (report === "invoices") {
    const invoices = await m.Invoice.findAll({ where: { issuedAt: { [Op.between]: [from, to] } }, include: [{ model: m.CreditNote, as: "creditNotes", attributes: ["total"] }], order: [["issuedAt", "ASC"], ["number", "ASC"]] });
    const orders = await m.Order.findAll({ where: { orderId: [...new Set(invoices.map((i) => i.orderId))] }, include: [{ model: m.Customer, as: "customer", attributes: ["name"] }] });
    const orderById = new Map(orders.map((o) => [o.orderId, o]));
    const rows = invoices.map((i) => {
      const o: any = orderById.get(i.orderId);
      const creditedPaise = i.creditNotes.reduce((s: number, n: any) => s + Number(n.total), 0);
      return {
        number: i.number, type: i.type === "exchange" ? "Exchange" : "Sale", date: i.issuedAt.toISOString().slice(0, 10), order: o?.number || "", customer: o?.customer?.name || o?.shippingAddress?.name || "",
        placeOfSupply: i.placeOfSupply, taxable: rupees(i.taxableTotal), cgst: rupees(i.cgst), sgst: rupees(i.sgst), igst: rupees(i.igst), total: rupees(i.total), credited: rupees(creditedPaise), net: rupees(Number(i.total) - creditedPaise),
      };
    });
    return sendReport(req, res, [{ key: "number", label: "Invoice" }, { key: "type", label: "Type" }, { key: "date", label: "Date" }, { key: "order", label: "Order" }, { key: "customer", label: "Customer" }, { key: "placeOfSupply", label: "Place of supply" }, { key: "taxable", label: "Taxable ₹" }, { key: "cgst", label: "CGST ₹" }, { key: "sgst", label: "SGST ₹" }, { key: "igst", label: "IGST ₹" }, { key: "total", label: "Total ₹" }, { key: "credited", label: "Credit notes ₹" }, { key: "net", label: "Net ₹" }], rows, "invoices");
  }

  if (report === "sales") {
    const orders = await m.Order.findAll({ where: placed, include: [{ model: m.OrderItem, as: "items", attributes: ["status", "netPaid", "unitPrice", "discountAllocated"] }] });
    const days: Record<string, any> = {};
    orders.forEach((o) => {
      const d = (days[o.placedAt.toISOString().slice(0, 10)] ||= { day: o.placedAt.toISOString().slice(0, 10), orders: 0, units: 0, gross: 0, discount: 0, net: 0, shipping: 0, cod: 0, cancelled: 0 });
      d.orders += 1;
      d.shipping += rupees(o.shippingFee);
      d.cod += rupees(o.codFee);
      o.items.forEach((i: any) => {
        if (SOLD.includes(i.status)) { d.units += 1; d.gross += rupees(i.unitPrice); d.discount += rupees(i.discountAllocated); d.net += rupees(i.netPaid); } else d.cancelled += 1;
      });
    });
    const rows = Object.values(days).sort((a, b) => a.day.localeCompare(b.day));
    return sendReport(req, res, [{ key: "day", label: "Day" }, { key: "orders", label: "Orders" }, { key: "units", label: "Units" }, { key: "gross", label: "Gross ₹" }, { key: "discount", label: "Discount ₹" }, { key: "net", label: "Net ₹" }, { key: "shipping", label: "Shipping ₹" }, { key: "cod", label: "COD fees ₹" }, { key: "cancelled", label: "Cancelled/expired units" }], rows, "sales");
  }

  if (report === "gst") {
    const invoices = await m.Invoice.findAll({ where: { issuedAt: { [Op.between]: [from, to] } }, raw: true });
    const notes = await m.CreditNote.findAll({ where: { issuedAt: { [Op.between]: [from, to] } }, include: [{ model: m.Invoice, as: "invoice", attributes: ["number", "placeOfSupply"] }] });
    const rows = [
      ...invoices.map((i) => ({ type: i.type === "exchange" ? "Exchange invoice" : "Invoice", number: i.number, reference: "", date: i.issuedAt.toISOString().slice(0, 10), placeOfSupply: i.placeOfSupply, taxable: rupees(i.taxableTotal), cgst: rupees(i.cgst), sgst: rupees(i.sgst), igst: rupees(i.igst), total: rupees(i.total) })),
      ...notes.map((n) => ({ type: "Credit note", number: n.number, reference: n.invoice.number, date: n.issuedAt.toISOString().slice(0, 10), placeOfSupply: n.invoice.placeOfSupply, taxable: -rupees(n.taxableTotal), cgst: -rupees(n.cgst), sgst: -rupees(n.sgst), igst: -rupees(n.igst), total: -rupees(n.total) })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
    return sendReport(req, res, [{ key: "type", label: "Type" }, { key: "number", label: "Number" }, { key: "reference", label: "Against invoice" }, { key: "date", label: "Date" }, { key: "placeOfSupply", label: "Place of supply" }, { key: "taxable", label: "Taxable ₹" }, { key: "cgst", label: "CGST ₹" }, { key: "sgst", label: "SGST ₹" }, { key: "igst", label: "IGST ₹" }, { key: "total", label: "Total ₹" }], rows, "gst");
  }

  if (report === "margin") {
    const items = await m.OrderItem.findAll({ where: { status: { [Op.in]: SOLD } }, include: [{ model: m.Order, as: "order", where: placed, attributes: [] }] });
    const groups: Record<string, any> = {};
    items.forEach((i) => {
      const key = `${i.designTitleSnap}|${i.variantSnap.productType}`;
      const g = (groups[key] ||= { design: i.designTitleSnap, product: i.variantSnap.productType, units: 0, net: 0, gst: 0, production: 0, margin: 0 });
      g.units += 1;
      g.net += rupees(i.netPaid);
      g.gst += rupees(Number(i.cgst) + Number(i.sgst) + Number(i.igst));
      g.production += rupees(i.productionCostSnapshot);
      g.margin += rupees(grossMargin(i));
    });
    const rows = Object.values(groups).sort((a, b) => b.margin - a.margin);
    return sendReport(req, res, [{ key: "design", label: "Design" }, { key: "product", label: "Product" }, { key: "units", label: "Units" }, { key: "net", label: "Net paid ₹" }, { key: "gst", label: "GST ₹" }, { key: "production", label: "Production ₹" }, { key: "margin", label: "Margin before shipping & gateway ₹" }], rows, "gross-margin");
  }

  if (report === "coupons") {
    const coupons = await m.Coupon.findAll({ where: { isRemoved: false }, raw: true });
    const uses = await m.CouponRedemption.findAll({ where: { at: { [Op.between]: [from, to] } }, raw: true });
    const rows = coupons.map((c) => {
      const u = uses.filter((x) => x.couponId === c.couponId);
      return { code: c.code, type: c.type, uses: u.length, discount: rupees(u.reduce((s, x) => s + Number(x.discount), 0)), active: c.isActive ? "yes" : "no" };
    }).sort((a, b) => b.uses - a.uses);
    return sendReport(req, res, [{ key: "code", label: "Code" }, { key: "type", label: "Type" }, { key: "uses", label: "Uses" }, { key: "discount", label: "Discount given ₹" }, { key: "active", label: "Active" }], rows, "coupons");
  }

  if (report === "returns") {
    const requests = await m.ReturnRequest.findAll({ where: { createdAt: { [Op.between]: [from, to] } }, include: [{ model: m.ReturnItem, as: "items", include: [{ model: m.OrderItem, as: "orderItem", attributes: ["designTitleSnap", "variantSnap", "netPaid"] }] }, { model: m.Order, as: "order", attributes: ["number"] }] });
    const rows = requests.flatMap((r) => r.items.map((i: any) => ({ return: r.returnRequestId, order: r.order.number, date: r.createdAt.toISOString().slice(0, 10), item: `${i.orderItem.designTitleSnap} ${i.orderItem.variantSnap.productType} ${i.orderItem.variantSnap.size}`, reason: i.reason, qc: i.qcResult, outcome: i.outcome || "", value: rupees(i.orderItem.netPaid), status: r.status })));
    return sendReport(req, res, [{ key: "return", label: "Return #" }, { key: "order", label: "Order" }, { key: "date", label: "Date" }, { key: "item", label: "Item" }, { key: "reason", label: "Reason" }, { key: "qc", label: "QC" }, { key: "outcome", label: "Outcome" }, { key: "value", label: "Value ₹" }, { key: "status", label: "Status" }], rows, "returns");
  }

  if (report === "rto") {
    const rows = (await m.RtoStat.findAll({ where: { keyType: req.query.by === "phone" ? "phone" : "pincode" }, order: [["rateBp", "DESC"]], raw: true })).map((r) => ({ key: r.key, orders: r.orders, delivered: r.delivered, rto: r.rto, rate: `${(r.rateBp / 100).toFixed(1)}%` }));
    return sendReport(req, res, [{ key: "key", label: req.query.by === "phone" ? "Phone" : "Pincode" }, { key: "orders", label: "Settled orders" }, { key: "delivered", label: "Delivered" }, { key: "rto", label: "RTO" }, { key: "rate", label: "RTO rate" }], rows, "rto");
  }

  if (report === "searches") {
    const queries = await m.SearchQuery.findAll({ where: { resultsCount: 0, at: { [Op.between]: [from, to] } }, raw: true });
    const counts: Record<string, number> = {};
    queries.forEach((q) => (counts[q.q.toLowerCase()] = (counts[q.q.toLowerCase()] || 0) + 1));
    const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([q, times]) => ({ q, times }));
    return sendReport(req, res, [{ key: "q", label: "Search" }, { key: "times", label: "Times" }], rows, "zero-result-searches");
  }

  if (report === "designs") {
    const designs = await m.Design.findAll({ where: { isRemoved: false }, include: [{ model: m.Listing, as: "listings", attributes: ["listingId"] }] });
    const stats = await m.ListingDailyStat.findAll({ where: { day: { [Op.between]: [from.toISOString().slice(0, 10), to.toISOString().slice(0, 10)] } }, raw: true });
    const items = await m.OrderItem.findAll({ where: { status: { [Op.in]: SOLD } }, include: [{ model: m.Order, as: "order", where: placed, attributes: [] }] });
    // Every shopper's own design together, as one line.
    const own = designs.filter((d) => d.status === "custom");
    const groups: { title: string; status: string; listings: any[] }[] = [...designs.filter((d) => d.status !== "custom"), ...(own.length ? [{ title: "Customers' own designs", status: "custom", listings: own.flatMap((d) => d.listings) }] : [])];
    const rows = groups.map((d) => {
      const listingIds = new Set(d.listings.map((l: any) => l.listingId));
      const s = stats.filter((x) => listingIds.has(x.listingId));
      const sold = items.filter((i) => listingIds.has(i.listingId));
      return { design: d.title, status: d.status, views: s.reduce((a, x) => a + x.views, 0), addToCarts: s.reduce((a, x) => a + x.addToCarts, 0), units: sold.length, revenue: rupees(sold.reduce((a, i) => a + Number(i.netPaid), 0)), margin: rupees(sold.reduce((a, i) => a + grossMargin(i), 0)) };
    }).sort((a, b) => b.revenue - a.revenue);
    return sendReport(req, res, [{ key: "design", label: "Design" }, { key: "status", label: "Status" }, { key: "views", label: "Views" }, { key: "addToCarts", label: "Add to carts" }, { key: "units", label: "Units sold" }, { key: "revenue", label: "Revenue ₹" }, { key: "margin", label: "Gross margin ₹" }], rows, "design-analytics");
  }

  return { status: 404, message: "Unknown report" };
}));

export default router;
