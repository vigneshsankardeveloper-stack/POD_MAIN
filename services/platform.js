// Shared plumbing for the POD admin routes: errors, settings, document numbers, audit log.
const { pod } = require("../models/pod");
const { financialYear } = require("./money");

class HttpError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

// Wraps an async route: thrown HttpErrors become their status, validation errors 400, the rest 500.
const handle = (fn) => async (req, res) => {
  try {
    const result = await fn(req, res);
    if (!res.headersSent) res.status(result?.status || 200).json({ status: result?.status || 200, ...result });
  } catch (error) {
    const status = error.status || (error.name?.startsWith("Sequelize") && error.name !== "SequelizeDatabaseError" ? 400 : 500);
    const message = error.name === "SequelizeUniqueConstraintError" ? `${Object.keys(error.fields || {}).join(", ") || "Value"} already exists` : error.errors?.[0]?.message || error.message;
    if (status === 500) console.error(error);
    res.status(status).json({ status, message, ...(error.errors && !Array.isArray(error.errors) ? { errors: error.errors } : {}) });
  }
};

const need = (condition, message, status = 400) => {
  if (!condition) throw new HttpError(status, message);
};

const toInt = (value) => (value === "" || value == null ? null : Number.parseInt(value, 10));

// Settings with documented defaults (doc 08). Items marked CA/owner are placeholders until confirmed.
const SETTING_DEFAULTS = {
  "shipping.freeThreshold": 49900, // Q8: free above ₹499
  "shipping.flatFee": 5900, // Q8: else ₹59
  "shipping.feeSac": "996812", // CA to confirm (Q10)
  "shipping.feeGstRateBp": 1800, // CA to confirm (Q10)
  "cod.enabled": true, // Q7
  "cod.fee": 4900, // Q7: ₹49
  "cod.maxValue": 300000, // Q7: ≤ ₹3,000
  "cod.phoneRtoLimit": 2, // F-33: ≥ 2 RTOs in 12 months
  "cod.pincodeRtoRateBp": 3500, // F-33: > 35%
  "cod.pincodeMinOrders": 20, // F-33: over ≥ 20 orders
  "cod.maxOpenOrders": 2, // F-33
  "cod.firstOrderMax": 150000, // F-33: first orders above ₹1,500
  "returns.windowDays": 7, // Q9
  "tax.brandStateCode": "33", // Q10: owner/CA to confirm the GSTIN state
  "tax.gstin": "", // Q10
  "pricing.marginFloor": 0, // F-62: price ≥ production cost + floor
  "pricing.avgShippingCost": 6000, // F-62 margin hint
  "pricing.gatewayFeeBp": 200, // F-62 margin hint
  "shipping.togetherWindowDays": 2, // Q29
  "orders.prefix": "AS",
  "designs.defaultProductTypeIds": [],
  "store.maintenanceMode": false,
};

const getSettings = async (sequelize, transaction) => {
  const rows = await pod(sequelize).Setting.findAll({ raw: true, transaction });
  const stored = Object.fromEntries(rows.map((r) => [r.key, typeof r.value === "string" ? safeJson(r.value) : r.value]));
  const all = { ...SETTING_DEFAULTS, ...stored };
  return {
    all,
    freeShipThreshold: Number(all["shipping.freeThreshold"]),
    shippingFlat: Number(all["shipping.flatFee"]),
    codFee: Number(all["cod.fee"]),
    get: (key) => all[key],
  };
};

const safeJson = (text) => {
  try { return JSON.parse(text); } catch { return text; }
};

// Gap-free number per series and financial year: locks the sequence row inside the caller's transaction.
const nextNumber = async (sequelize, series, transaction, date = new Date()) => {
  const { DocumentSequence } = pod(sequelize);
  const fy = financialYear(date);
  await DocumentSequence.findOrCreate({ where: { series, fy }, defaults: { nextValue: 1 }, transaction });
  const row = await DocumentSequence.findOne({ where: { series, fy }, transaction, lock: transaction.LOCK.UPDATE });
  const value = Number(row.nextValue);
  await row.update({ nextValue: value + 1 }, { transaction });
  return { fy, value };
};

const formatNumber = (prefix, fy, value) => `${prefix}/${fy}/${String(value).padStart(6, "0")}`;

// Append-only admin audit log (F-81): who, what, before -> after, when, IP.
const writeAudit = (req, action, entity, entityId, before, after, transaction) =>
  pod(req.sequelize).AuditLog.create({
    staffId: req.user?.userId || null,
    action,
    entity,
    entityId: entityId == null ? null : String(entityId),
    before: before ?? null,
    after: after ?? null,
    ip: (req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim().slice(0, 45),
  }, { transaction });

const plain = (record) => (record?.get ? record.get({ plain: true }) : record);

const listQuery = (req) => ({
  page: Math.max(Number(req.query.page) || 1, 1),
  limit: Math.min(Number(req.query.limit) || 100, 500),
});

module.exports = { HttpError, handle, need, toInt, SETTING_DEFAULTS, getSettings, nextNumber, formatNumber, writeAudit, plain, listQuery };
