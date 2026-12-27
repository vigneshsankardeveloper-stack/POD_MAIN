// Shared plumbing for the POD admin routes: errors, settings, document numbers, audit log.
import type { Response } from "express";
import type { Sequelize, Transaction } from "sequelize";
import type { Req } from "../types";
import { pod } from "../models/pod";
import { financialYear } from "./money";

class HttpError extends Error {
  status: number;
  errors?: Record<string, string>;
  constructor(status: number, message: string, errors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

// Wraps an async route: thrown HttpErrors become their status, validation errors 400, the rest 500.
const handle = (fn: (req: Req, res: Response) => unknown) => async (req: Req, res: Response) => {
  try {
    const result = (await fn(req, res)) as { status?: number } | undefined;
    if (!res.headersSent) res.status(result?.status || 200).json({ status: result?.status || 200, ...result });
  } catch (error) {
    const status = error.status || (error.name?.startsWith("Sequelize") && error.name !== "SequelizeDatabaseError" ? 400 : 500);
    const message = error.name === "SequelizeUniqueConstraintError" ? `${Object.keys(error.fields || {}).join(", ") || "Value"} already exists` : error.errors?.[0]?.message || error.message;
    if (status === 500) console.error(error);
    res.status(status).json({ status, message, ...(error.errors && !Array.isArray(error.errors) ? { errors: error.errors } : {}) });
  }
};

// TypeScript narrows on it: after need(order, ...), `order` is known to exist.
const need: (condition: unknown, message?: string | null, status?: number) => asserts condition = (condition, message, status = 400) => {
  if (!condition) throw new HttpError(status, message || "Invalid request");
};

const toInt = (value: any): number | null => (value === "" || value == null ? null : Number.parseInt(value, 10));

// Settings with documented defaults (doc 08). Items marked CA/owner are placeholders until confirmed.
const SETTING_DEFAULTS: Record<string, any> = {
  "shipping.flatFee": 5900, // Q8: ₹59 for an order no shipping rule covers (the rules are the shipping_rules table)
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
  "orders.prefix": "AS",
  "designs.defaultProductTypeIds": [],
  "store.maintenanceMode": false,
  "store.whatsappNumber": "", // customers chat with the shop on this number; empty hides the button in the store
  "messaging.whatsappEnabled": false, // WhatsApp through Twilio (services/whatsapp.ts); off until the account is ready
};

export interface Settings {
  all: Record<string, any>;
  shippingFlat: number;
  codFee: number;
  get: (key: string) => any;
}
const getSettings = async (sequelize: Sequelize, transaction?: Transaction): Promise<Settings> => {
  const rows = await pod(sequelize).Setting.findAll({ raw: true, transaction });
  const stored = Object.fromEntries(rows.map((r: any) => [r.key, typeof r.value === "string" ? safeJson(r.value) : r.value]));
  const all = { ...SETTING_DEFAULTS, ...stored };
  return {
    all,
    shippingFlat: Number(all["shipping.flatFee"]),
    codFee: Number(all["cod.fee"]),
    get: (key) => all[key],
  };
};

const safeJson = (text: string): unknown => {
  try { return JSON.parse(text); } catch { return text; }
};

// Gap-free number per series and financial year: locks the sequence row inside the caller's transaction.
const nextNumber = async (sequelize: Sequelize, series: string, transaction: Transaction, date = new Date()) => {
  const { DocumentSequence } = pod(sequelize);
  const fy = financialYear(date);
  await DocumentSequence.findOrCreate({ where: { series, fy }, defaults: { nextValue: 1 }, transaction });
  const row = await DocumentSequence.findOne({ where: { series, fy }, transaction, lock: transaction.LOCK.UPDATE });
  const value = Number(row.nextValue);
  await row.update({ nextValue: value + 1 }, { transaction });
  return { fy, value };
};

const formatNumber = (prefix: string, fy: string, value: number) => `${prefix}/${fy}/${String(value).padStart(6, "0")}`;

// Address and browser of a request, as the audit log and store tracking keep them.
const clientOf = (req: Req) => ({
  ip: String(req.ip || "").replace(/^::ffff:/, "").slice(0, 45) || null,
  userAgent: String(req.headers["user-agent"] || "").slice(0, 300) || null,
});

// Never copied into the audit log.
const SECRET_FIELDS = ["password", "verificationCode", "expirationTime", "token"];
const withoutSecrets = (value: any): any =>
  value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).filter(([key]) => !SECRET_FIELDS.includes(key))) : value ?? null;

// Append-only admin audit log (F-81): who, what, before -> after, when, from which menu, IP and browser.
const writeAudit = (req: Req, action: string, entity: string, entityId: string | number | null, before: unknown, after: unknown, transaction?: Transaction) =>
  pod(req.sequelize).AuditLog.create({
    userId: req.user?.userId || null,
    action,
    entity,
    entityId: entityId == null ? null : String(entityId).slice(0, 40),
    menuRoute: req.menuRoute || null,
    before: withoutSecrets(before),
    after: withoutSecrets(after),
    ...clientOf(req),
  }, { transaction });

// Sign-in events (login, failed login, logout, ...). A logging problem never blocks signing in.
const writeSignInAudit = async (req: Req, action: string, userId: number, details: Record<string, unknown> | null = null) => {
  try {
    await pod(req.sequelize).AuditLog.create({ userId, action, entity: "Session", after: details, ...clientOf(req) });
  } catch (error) {
    console.error("Could not write the sign-in audit entry:", error.message);
  }
};

// Every table's primary key is named after the table (orders.orderId, product_styles.productStyleId).
// keyName(Model) is that column; keyOf(record) is a row's value of it.
const keyName = (model: any): string => model.primaryKeyAttribute;
const keyOf = (record: any): any => (record ? record.get?.(record.constructor.primaryKeyAttribute) ?? record[record.constructor?.primaryKeyAttribute] : undefined);

// A copy: get() can hand back the record's own values, and an audit entry's "before" must not change with the record.
const plain = (record: any): any => (record?.get ? { ...record.get({ plain: true }) } : record);

const listQuery = (req: Req) => ({
  page: Math.max(Number(req.query.page) || 1, 1),
  limit: Math.min(Number(req.query.limit) || 100, 500),
});

/** A WhatsApp number as wa.me needs it: country code and digits only. Ten digits are taken as Indian. "" stays empty, null is not a number. */
const whatsappNumber = (raw: unknown): string | null => {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  if (!/^\+?[\d\s()-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "").replace(/^0+/, "");
  const full = /^[6-9]\d{9}$/.test(digits) && !text.startsWith("+") ? `91${digits}` : digits;
  return /^\d{11,15}$/.test(full) ? full : null;
};

export { whatsappNumber, HttpError, handle, need, toInt, SETTING_DEFAULTS, getSettings, nextNumber, formatNumber, writeAudit, writeSignInAudit, clientOf, plain, keyName, keyOf, listQuery };
