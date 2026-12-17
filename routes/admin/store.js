// Admin → Coupons, Customers, CMS, Collections, Settings, Audit log (doc 02 D9/D10/D11/D13; doc 03 F-07, F-31, F-33, F-80..F-85).
const express = require("express");
const { Op, fn, col } = require("sequelize");
const { authenticateToken, requireMenu } = require("../../middlewares/verification");
const { pod } = require("../../models/pod");
const { adminCrud } = require("../../utils/adminCrud");
const { handle, need, writeAudit, plain, getSettings, SETTING_DEFAULTS } = require("../../services/platform");
const { saveMedia } = require("../../utils/mediaFiles");

const router = express.Router();
const slugOk = (s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(s || ""));
const dateOrder = (b, r) => {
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
  const rows = await m.CouponRedemption.findAll({ where: { couponId: req.params.id }, order: [["id", "DESC"]], limit: 500, raw: true });
  return { data: { redemptions: rows, count: rows.length, totalDiscount: rows.reduce((s, r) => s + Number(r.discount), 0) } };
}));

// ---- Customers (F-33 manual COD block, F-75 anonymise) ----
const CUSTOMERS = "/customers";
router.get("/customers", authenticateToken(), requireMenu(CUSTOMERS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const where = { isRemoved: false };
  if (req.query.search) where[Op.or] = ["name", "phone", "email"].map((f) => ({ [f]: { [Op.like]: `%${req.query.search}%` } }));
  const customers = await m.Customer.findAll({ where, order: [["id", "DESC"]], limit: 1000, raw: true });
  const stats = await m.Order.findAll({ attributes: ["customerId", [fn("COUNT", col("id")), "orders"], [fn("SUM", col("grandTotal")), "spent"]], where: { paymentStatus: { [Op.in]: ["paid", "cod"] } }, group: ["customerId"], raw: true });
  const rto = await m.RtoStat.findAll({ where: { keyType: "phone" }, raw: true });
  const byId = Object.fromEntries(stats.map((s) => [s.customerId, s]));
  const rtoBy = Object.fromEntries(rto.map((r) => [r.key, r]));
  return { data: customers.map((c) => ({ ...c, orders: Number(byId[c.id]?.orders || 0), spent: Number(byId[c.id]?.spent || 0), rto: rtoBy[c.phone]?.rto || 0, rtoRateBp: rtoBy[c.phone]?.rateBp || 0 })) };
}));
router.get("/customers/:id", authenticateToken(), requireMenu(CUSTOMERS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const customer = await m.Customer.findOne({ where: { id: req.params.id, isRemoved: false }, include: [{ model: m.Address, as: "addresses", where: { isRemoved: false }, required: false }, { model: m.Order, as: "orders", attributes: ["id", "number", "derivedStatus", "paymentMethod", "paymentStatus", "grandTotal", "placedAt"] }], order: [[{ model: m.Order, as: "orders" }, "id", "DESC"]] });
  need(customer, "Customer not found", 404);
  const decisions = await m.CodDecision.findAll({ where: { phone: customer.phone }, order: [["id", "DESC"]], limit: 50 });
  const rto = await m.RtoStat.findOne({ where: { keyType: "phone", key: customer.phone } });
  return { data: { ...plain(customer), codDecisions: decisions, rto } };
}));
router.put("/customers/:id", authenticateToken(), requireMenu(CUSTOMERS, "write"), handle(async (req) => {
  const m = pod(req.sequelize);
  const customer = await m.Customer.findOne({ where: { id: req.params.id, isRemoved: false } });
  need(customer, "Customer not found", 404);
  const before = plain(customer);
  const patch = {};
  if ("name" in req.body) patch.name = String(req.body.name || "").trim() || null;
  if ("email" in req.body) { const e = String(req.body.email || "").trim(); need(!e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e), "Email is not valid"); patch.email = e || null; }
  if ("status" in req.body) { need(["active", "blocked"].includes(req.body.status), "Status must be active or blocked"); patch.status = req.body.status; }
  if ("codBlocked" in req.body) {
    patch.codBlocked = req.body.codBlocked === true || req.body.codBlocked === "true" || req.body.codBlocked === 1 || req.body.codBlocked === "1";
    patch.codBlockReason = patch.codBlocked ? String(req.body.codBlockReason || "Blocked by staff").slice(0, 200) : null;
  }
  await customer.update(patch);
  await writeAudit(req, "update", "Customer", customer.id, before, plain(customer));
  return { message: "Customer updated", data: customer };
}));
// Account deletion (F-75): personal data anonymised; orders kept for tax.
router.post("/customers/:id/anonymise", authenticateToken(), requireMenu(CUSTOMERS, "delete"), handle(async (req) => {
  const m = pod(req.sequelize);
  const customer = await m.Customer.findOne({ where: { id: req.params.id, isRemoved: false } });
  need(customer, "Customer not found", 404);
  need(!customer.anonymisedAt, "Already anonymised");
  await req.sequelize.transaction(async (transaction) => {
    await customer.update({ name: null, email: null, phone: `anon-${customer.id}`, anonymisedAt: new Date(), status: "blocked" }, { transaction });
    await m.Address.update({ isRemoved: true }, { where: { customerId: customer.id }, transaction });
    await writeAudit(req, "anonymise", "Customer", customer.id, null, { anonymisedAt: new Date() }, transaction);
  });
  return { message: "Customer data anonymised; orders kept for tax records" };
}));

// ---- Media uploads (banner / collection images): raw image body; returns { key }. ?for=banners|collections ----
const MEDIA_MENUS = { banners: "/cms/banners", collections: "/catalog/collections" };
router.post("/media", authenticateToken(), (req, res, next) => requireMenu(MEDIA_MENUS[req.query.for] || MEDIA_MENUS.banners, "write")(req, res, next),
  express.raw({ type: () => true, limit: "20mb" }), handle(async (req) => {
    const { key, info } = saveMedia(req.body);
    return { status: 201, message: "Image uploaded", data: { key, ...info } };
  }));

// ---- Collections (F-07) ----
router.use("/collections", adminCrud("Collection", {
  route: "/catalog/collections", label: "Collection", order: [["sort", "ASC"], ["id", "DESC"]],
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
router.use("/cms/navigation", adminCrud("NavItem", { route: "/cms/navigation", label: "Menu link", order: [["sort", "ASC"]], fields: ["parentId", "label", "linkUrl", "sort"], searchFields: ["label"], validate: (req, b, r) => (!r && (!b.label || !b.linkUrl) ? "Label and link are required" : null) }));
router.use("/cms/home-sections", adminCrud("HomeSection", { route: "/cms/home-sections", label: "Home section", order: [["sort", "ASC"]], fields: ["type", "title", "config", "sort"], beforeSave: (req, b) => ({ ...b, ...(typeof b.config === "string" ? { config: b.config ? JSON.parse(b.config) : null } : {}) }), validate: (req, b, r) => (!r && (!b.type || !b.title) ? "Type and title are required" : null) }));
router.use("/cms/pages", adminCrud("Page", {
  route: "/cms/pages", label: "Page", fields: ["slug", "title", "body", "seoTitle", "seoDescription", "published"], searchFields: ["title", "slug"],
  beforeSave: (req, b) => ({ ...b, ...("published" in b ? { published: b.published === true || b.published === "true" || b.published === 1 || b.published === "1" } : {}) }),
  validate: (req, b, r) => { const v = { ...(r ? plain(r) : {}), ...b }; return !v.title ? "Title is required" : !slugOk(v.slug) ? "Slug must be lowercase words joined by dashes" : null; },
}));
router.use("/cms/faqs", adminCrud("Faq", { route: "/cms/faqs", label: "FAQ", order: [["groupName", "ASC"], ["sort", "ASC"]], fields: ["question", "answer", "groupName", "sort"], searchFields: ["question"], validate: (req, b, r) => (!r && (!b.question || !b.answer) ? "Question and answer are required" : null) }));

// ---- Settings (F-85) and audit log (F-81) ----
const SETTINGS = "/settings";
router.get("/settings", authenticateToken(), requireMenu(SETTINGS, "read"), handle(async (req) => {
  const settings = await getSettings(req.sequelize);
  return { data: Object.keys({ ...SETTING_DEFAULTS, ...settings.all }).map((key) => ({ id: key, key, value: settings.all[key], isDefault: JSON.stringify(settings.all[key]) === JSON.stringify(SETTING_DEFAULTS[key]) })) };
}));
router.put("/settings/:key", authenticateToken(), requireMenu(SETTINGS, "write"), handle(async (req) => {
  const m = pod(req.sequelize);
  const key = req.params.key;
  need(key in SETTING_DEFAULTS || key === "designs.contentCanPublish", "Unknown setting");
  const fallback = SETTING_DEFAULTS[key] ?? false;
  let value = req.body.value;
  if (typeof fallback === "number") { value = Number(value); need(Number.isFinite(value) && value >= 0, "Enter a number of zero or more"); }
  else if (typeof fallback === "boolean") value = value === true || value === "true" || value === 1 || value === "1";
  else if (Array.isArray(fallback)) { if (typeof value === "string") value = value.split(",").map((v) => v.trim()).filter(Boolean); need(Array.isArray(value), "Enter a list"); }
  else value = String(value ?? "");
  if (key === "tax.brandStateCode") need(/^\d{2}$/.test(value), "State code must be 2 digits");
  const existing = await m.Setting.findByPk(key);
  const before = existing ? existing.value : fallback;
  if (existing) await existing.update({ value, updatedBy: req.user.userId });
  else await m.Setting.create({ key, value, updatedBy: req.user.userId });
  await writeAudit(req, "update", "Setting", key, { value: before }, { value });
  return { message: "Setting saved", data: { key, value } };
}));
router.get("/audit-log", authenticateToken(), requireMenu("/audit-log", "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const where = {};
  if (req.query.entity) where.entity = req.query.entity;
  if (req.query.staffId) where.staffId = req.query.staffId;
  const rows = await m.AuditLog.findAll({ where, order: [["id", "DESC"]], limit: Math.min(Number(req.query.limit) || 500, 2000), raw: true });
  const User = require("../../models/user");
  const staff = Object.fromEntries((await User(req.sequelize).findAll({ where: { id: [...new Set(rows.map((r) => r.staffId).filter(Boolean))] }, attributes: ["id", "name"], raw: true })).map((u) => [u.id, u.name]));
  return { data: rows.map((r) => ({ ...r, staffName: staff[r.staffId] || (r.staffId ? `#${r.staffId}` : "System") })) };
}));

module.exports = router;
