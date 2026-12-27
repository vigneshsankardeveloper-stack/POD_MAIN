// Admin → Coupons, Customers, CMS, Collections, Settings (doc 02 D9/D10/D11/D13; doc 03 F-07, F-31, F-33, F-80..F-85).
import express from "express";
import { Op, fn, col } from "sequelize";
import { authenticateToken, requireMenu } from "../../middlewares/verification";
import { pod } from "../../models/pod";
import { adminCrud } from "../../utils/adminCrud";
import { handle, need, writeAudit, plain, getSettings, SETTING_DEFAULTS, whatsappNumber } from "../../services/platform";
import { saveMedia } from "../../utils/mediaFiles";
import { customerPhotos } from "../../utils/userPhotos";

const router = express.Router();
const slugOk = (s: any) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(s || ""));
const dateOrder = (b: any, r: any) => {
  const starts = b.startsAt ?? r?.startsAt;
  const ends = b.endsAt ?? r?.endsAt;
  return starts && ends && new Date(starts) > new Date(ends) ? "End must be after start" : null;
};

// ---- Coupons (F-31) ----
router.use("/coupons", adminCrud("Coupon", {
  route: "/coupons", label: "Coupon",
  fields: ["code", "type", "value", "maxDiscount", "minCart", "startsAt", "endsAt", "globalLimit", "perUserLimit", "firstOrderOnly", "scope"],
  searchFields: ["code"], filterFields: ["type"],
  beforeSave: (req, b) => ({ ...b, ...(b.code ? { code: String(b.code).trim().toUpperCase() } : {}), ...(typeof b.scope === "string" ? { scope: JSON.parse(b.scope || "{}") } : {}), ...("firstOrderOnly" in b ? { firstOrderOnly: b.firstOrderOnly === true || b.firstOrderOnly === "true" || b.firstOrderOnly === 1 } : {}) }),
  validate: async (req, b, r) => {
    const v = { ...(r ? plain(r) : {}), ...b };
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(String(v.code || ""))) return "Code: 3–40 letters, numbers, dash or underscore";
    if (!["pct", "flat", "free_ship"].includes(v.type)) return "Type must be pct, flat or free_ship";
    if (v.type === "pct" && !(Number(v.value) > 0 && Number(v.value) <= 10000)) return "Percent coupons need a value of 1–100%";
    if (v.type === "flat" && !(Number(v.value) > 0)) return "Flat coupons need an amount";
    for (const k of ["maxDiscount", "minCart", "globalLimit", "perUserLimit"]) if (v[k] != null && !(Number(v[k]) >= 0)) return `${k} must be zero or more`;
    if (v.scope && typeof v.scope === "string") { try { JSON.parse(v.scope); } catch { return "Scope must be valid JSON"; } }
    return dateOrder(b, r);
  },
}));
router.get("/coupons/:id/usage", authenticateToken(), requireMenu("/coupons", "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const rows = await m.CouponRedemption.findAll({ where: { couponId: req.params.id }, order: [["couponRedemptionId", "DESC"]], limit: 500, raw: true });
  return { data: { redemptions: rows, count: rows.length, totalDiscount: rows.reduce((s, r) => s + Number(r.discount), 0) } };
}));

// ---- Customers (F-33 manual COD block, F-75 anonymise) ----
const CUSTOMERS = "/customers";
router.get("/customers", authenticateToken(), requireMenu(CUSTOMERS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const where: Record<string | symbol, any> = { isRemoved: false };
  if (req.query.search) where[Op.or] = ["name", "phone", "email"].map((f) => ({ [f]: { [Op.like]: `%${req.query.search}%` } }));
  const customers = await m.Customer.findAll({ where, order: [["customerId", "DESC"]], limit: 1000, raw: true });
  const stats = await m.Order.findAll({ attributes: ["customerId", [fn("COUNT", col("orderId")), "orders"], [fn("SUM", col("grandTotal")), "spent"]], where: { paymentStatus: { [Op.in]: ["paid", "cod"] } }, group: ["customerId"], raw: true });
  const rto = await m.RtoStat.findAll({ where: { keyType: "phone" }, raw: true });
  const byId = Object.fromEntries(stats.map((s) => [s.customerId, s]));
  const rtoBy = Object.fromEntries(rto.map((r) => [r.key, r]));
  return { data: customers.map((c) => ({ ...c, orders: Number(byId[c.customerId]?.orders || 0), spent: Number(byId[c.customerId]?.spent || 0), rto: rtoBy[c.phone]?.rto || 0, rtoRateBp: rtoBy[c.phone]?.rateBp || 0 })) };
}));
router.get("/customers/:id", authenticateToken(), requireMenu(CUSTOMERS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const customer = await m.Customer.findOne({ where: { customerId: req.params.id, isRemoved: false }, include: [{ model: m.Address, as: "addresses", where: { isRemoved: false }, required: false }, { model: m.Order, as: "orders", attributes: ["orderId", "number", "derivedStatus", "paymentMethod", "paymentStatus", "grandTotal", "placedAt"] }], order: [[{ model: m.Order, as: "orders" }, "orderId", "DESC"]] });
  need(customer, "Customer not found", 404);
  const decisions = await m.CodDecision.findAll({ where: { phone: customer.phone }, order: [["codDecisionId", "DESC"]], limit: 50 });
  const rto = await m.RtoStat.findOne({ where: { keyType: "phone", key: customer.phone } });
  return { data: { ...plain(customer), codDecisions: decisions, rto } };
}));
router.put("/customers/:id", authenticateToken(), requireMenu(CUSTOMERS, "write"), handle(async (req) => {
  const m = pod(req.sequelize);
  const customer = await m.Customer.findOne({ where: { customerId: req.params.id, isRemoved: false } });
  need(customer, "Customer not found", 404);
  const before = plain(customer);
  const patch: Record<string, any> = {};
  if ("name" in req.body) patch.name = String(req.body.name || "").trim() || null;
  if ("email" in req.body) { const e = String(req.body.email || "").trim(); need(!e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e), "Email is not valid"); patch.email = e || null; }
  if ("status" in req.body) { need(["active", "blocked"].includes(req.body.status), "Status must be active or blocked"); patch.status = req.body.status; }
  if ("codBlocked" in req.body) {
    patch.codBlocked = req.body.codBlocked === true || req.body.codBlocked === "true" || req.body.codBlocked === 1 || req.body.codBlocked === "1";
    patch.codBlockReason = patch.codBlocked ? String(req.body.codBlockReason || "Blocked by staff").slice(0, 200) : null;
  }
  await customer.update(patch);
  await writeAudit(req, "update", "Customer", customer.customerId, before, plain(customer));
  return { message: "Customer updated", data: customer };
}));
// Account deletion (F-75): personal data anonymised; orders kept for tax.
router.post("/customers/:id/anonymise", authenticateToken(), requireMenu(CUSTOMERS, "delete"), handle(async (req) => {
  const m = pod(req.sequelize);
  const customer = await m.Customer.findOne({ where: { customerId: req.params.id, isRemoved: false } });
  need(customer, "Customer not found", 404);
  need(!customer.anonymisedAt, "Already anonymised");
  const { photoKey } = customer;
  await req.sequelize.transaction(async (transaction) => {
    await customer.update({ name: null, email: null, photoKey: null, phone: `anon-${customer.customerId}`, anonymisedAt: new Date(), status: "blocked" }, { transaction });
    await m.Address.update({ isRemoved: true }, { where: { customerId: customer.customerId }, transaction });
    await writeAudit(req, "anonymise", "Customer", customer.customerId, null, { anonymisedAt: new Date() }, transaction);
  });
  customerPhotos.removePhoto(photoKey);
  return { message: "Customer data anonymised; orders kept for tax records" };
}));

// ---- Media uploads (banner / collection images): raw image body; returns { key }. ?for=banners|collections ----
const MEDIA_MENUS: Record<string, string> = { banners: "/cms/banners", collections: "/catalog/collections" };
router.post("/media", authenticateToken(), (req, res, next) => requireMenu(MEDIA_MENUS[String(req.query.for)] || MEDIA_MENUS.banners, "write")(req, res, next),
  express.raw({ type: () => true, limit: "20mb" }), handle(async (req) => {
    const { key, info } = saveMedia(req.body);
    return { status: 201, message: "Image uploaded", data: { key, ...info } };
  }));

// ---- Collections (F-07) ----
router.use("/collections", adminCrud("Collection", {
  route: "/catalog/collections", label: "Collection", order: [["sort", "ASC"], ["collectionId", "DESC"]],
  fields: ["slug", "title", "intro", "bannerKey", "type", "rule", "startsAt", "endsAt", "sort"], searchFields: ["title", "slug"],
  beforeSave: (req, b) => ({ ...b, ...(typeof b.rule === "string" ? { rule: b.rule ? JSON.parse(b.rule) : null } : {}) }),
  validate: (req, b, r) => {
    const v = { ...(r ? plain(r) : {}), ...b };
    if (!v.title) return "Title is required";
    if (!slugOk(v.slug)) return "Slug must be lowercase words joined by dashes";
    if (!["rule", "manual"].includes(v.type)) return "Type must be rule or manual";
    if (typeof b.rule === "string" && b.rule) { try { JSON.parse(b.rule); } catch { return "Rule must be valid JSON, e.g. {\"tagIds\":[1]}"; } }
    return dateOrder(b, r);
  },
}));

// ---- CMS (F-82) ----
router.use("/cms/banners", adminCrud("Banner", { route: "/cms/banners", label: "Banner", order: [["sort", "ASC"]], fields: ["title", "desktopImageKey", "mobileImageKey", "linkUrl", "placement", "startsAt", "endsAt", "sort"], searchFields: ["title"], validate: (req, b, r) => (!r && !b.title ? "Title is required" : dateOrder(b, r)) }));
router.use("/cms/announcements", adminCrud("Announcement", { route: "/cms/announcements", label: "Announcement", fields: ["text", "couponCode", "startsAt", "endsAt"], searchFields: ["text"], validate: (req, b, r) => (!r && !b.text ? "Text is required" : dateOrder(b, r)) }));
router.use("/cms/navigation", adminCrud("NavItem", { route: "/cms/navigation", label: "Menu link", order: [["sort", "ASC"]], fields: ["parentNavItemId", "label", "linkUrl", "sort"], searchFields: ["label"], validate: (req, b, r) => (!r && (!b.label || !b.linkUrl) ? "Label and link are required" : null) }));
router.use("/cms/home-sections", adminCrud("HomeSection", { route: "/cms/home-sections", label: "Home section", order: [["sort", "ASC"]], fields: ["type", "title", "config", "sort"], beforeSave: (req, b) => ({ ...b, ...(typeof b.config === "string" ? { config: b.config ? JSON.parse(b.config) : null } : {}) }), validate: (req, b, r) => (!r && (!b.type || !b.title) ? "Type and title are required" : null) }));
router.use("/cms/pages", adminCrud("Page", {
  route: "/cms/pages", label: "Page", fields: ["slug", "title", "body", "seoTitle", "seoDescription", "published"], searchFields: ["title", "slug"],
  beforeSave: (req, b) => ({ ...b, ...("published" in b ? { published: b.published === true || b.published === "true" || b.published === 1 || b.published === "1" } : {}) }),
  validate: (req, b, r) => { const v = { ...(r ? plain(r) : {}), ...b }; return !v.title ? "Title is required" : !slugOk(v.slug) ? "Slug must be lowercase words joined by dashes" : null; },
}));
router.use("/cms/faqs", adminCrud("Faq", { route: "/cms/faqs", label: "FAQ", order: [["groupName", "ASC"], ["sort", "ASC"]], fields: ["question", "answer", "groupName", "sort"], searchFields: ["question"], validate: (req, b, r) => (!r && (!b.question || !b.answer) ? "Question and answer are required" : null) }));

// ---- Settings (F-85) ----
const SETTINGS = "/settings";
router.get("/settings", authenticateToken(), requireMenu(SETTINGS, "read"), handle(async (req) => {
  const settings = await getSettings(req.sequelize);
  return { data: Object.keys({ ...SETTING_DEFAULTS, ...settings.all }).map((key) => ({ key, value: settings.all[key], isDefault: JSON.stringify(settings.all[key]) === JSON.stringify(SETTING_DEFAULTS[key]) })) };
}));
// Checks, coerces and saves one setting, with an audit entry. Shared by Settings and Shipping Rules.
const saveSetting = async (req: any, key: string, raw: unknown) => {
  const m = pod(req.sequelize);
  need(key in SETTING_DEFAULTS || key === "designs.contentCanPublish", "Unknown setting");
  const fallback = SETTING_DEFAULTS[key] ?? false;
  let value: any = raw;
  if (typeof fallback === "number") { value = Number(value); need(Number.isFinite(value) && value >= 0, "Enter a number of zero or more"); }
  else if (typeof fallback === "boolean") value = value === true || value === "true" || value === 1 || value === "1";
  else if (Array.isArray(fallback)) { if (typeof value === "string") value = value.split(",").map((v) => v.trim()).filter(Boolean); need(Array.isArray(value), "Enter a list"); }
  else value = String(value ?? "");
  if (key === "tax.brandStateCode") need(/^\d{2}$/.test(value), "State code must be 2 digits");
  if (key === "store.whatsappNumber") { value = whatsappNumber(value); need(value !== null, "Enter a WhatsApp number with its country code, e.g. 91 and ten digits, or leave it empty"); }
  const existing = await m.Setting.findOne({ where: { key } });
  const before = existing ? existing.value : fallback;
  if (existing) await existing.update({ value, updatedBy: req.user.userId });
  else await m.Setting.create({ key, value, updatedBy: req.user.userId });
  await writeAudit(req, "update", "Setting", key, { value: before }, { value });
  return { key, value };
};
router.put("/settings/:key", authenticateToken(), requireMenu(SETTINGS, "write"), handle(async (req) => ({ message: "Setting saved", data: await saveSetting(req, req.params.key, req.body.value) })));

// ---- Shipping Rules (Store Config): fee by order value, plus the default fee for an order no rule covers ----
const SHIPPING_RULES = "/shipping-rules";
const DEFAULT_FEE = "shipping.flatFee";
const paise = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
router.get("/shipping-default-fee", authenticateToken(), requireMenu(SHIPPING_RULES, "read"), handle(async (req) => {
  const settings = await getSettings(req.sequelize);
  return { data: { fee: Number(settings.all[DEFAULT_FEE]) } };
}));
router.put("/shipping-default-fee", authenticateToken(), requireMenu(SHIPPING_RULES, "write"), handle(async (req) => {
  const { value } = await saveSetting(req, DEFAULT_FEE, req.body.fee);
  return { message: "Default shipping fee saved", data: { fee: value } };
}));
router.use("/shipping-rules", adminCrud("ShippingRule", {
  route: SHIPPING_RULES, label: "Shipping rule", fields: ["name", "minOrder", "maxOrder", "fee"], searchFields: ["name"], order: [["minOrder", "ASC"], ["shippingRuleId", "ASC"]],
  validate: async (req, b, r) => {
    const v = { ...(r ? plain(r) : {}), ...b, isActive: "isActive" in req.body ? Boolean(req.body.isActive) : r ? r.isActive : true };
    if (!String(v.name ?? "").trim()) return "Name is required";
    const min = paise(v.minOrder) ?? 0;
    const max = paise(v.maxOrder);
    const fee = paise(v.fee);
    if (!Number.isInteger(min) || min < 0) return "Order value from must be ₹0 or more";
    if (max !== null && (!Number.isInteger(max) || max <= min)) return "Order value below must be more than the from amount";
    if (fee === null || !Number.isInteger(fee) || fee < 0) return "Fee must be ₹0 or more";
    if (!v.isActive) return null;
    // Active rules may not overlap: ranges [min, max) and [otherMin, otherMax) overlap when each starts before the other ends.
    const others = await pod(req.sequelize).ShippingRule.findAll({ where: { isActive: true, isRemoved: false, ...(r ? { shippingRuleId: { [Op.ne]: r.shippingRuleId } } : {}) }, raw: true });
    const clash = others.find((o) => min < (o.maxOrder === null ? Infinity : Number(o.maxOrder)) && Number(o.minOrder) < (max === null ? Infinity : max));
    return clash ? `This order value range overlaps "${clash.name}". Change the amounts, or switch one of them off.` : null;
  },
}));

export default router;
