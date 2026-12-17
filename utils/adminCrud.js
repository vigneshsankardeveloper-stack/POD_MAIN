// List / get / create / update / remove routes for a POD model, guarded by a menu's role flags
// (requireMenuByMethod) and written to the audit log. Like utils/crudRouter.js, but with a field whitelist,
// a validate hook and audit entries, which every admin mutation needs (F-81).
const express = require("express");
const { Op } = require("sequelize");
const { authenticateToken, requireMenuByMethod } = require("../middlewares/verification");
const { pod } = require("../models/pod");
const { handle, need, writeAudit, plain } = require("../services/platform");

// fields: writable keys. validate(req, body, record) -> throws/returns message. include(m) -> include for list/get.
// searchFields: columns `?search=` matches. filterFields: columns that `?field=value` filters on.
// beforeSave(req, body, record) can adjust the body. guard(req, record, action) -> message to refuse.
const adminCrud = (modelName, { route, label, fields, searchFields = [], filterFields = [], validate, include, order = [["id", "DESC"]], beforeSave, guard, softDelete = true, list } = {}) => {
  const router = express.Router();
  router.use(authenticateToken(), requireMenuByMethod(route));
  const Model = (req) => pod(req.sequelize)[modelName];
  const pick = (body) => Object.fromEntries(fields.filter((f) => f in body).map((f) => [f, body[f] === "" ? null : body[f]]));
  const baseWhere = (req) => (Model(req).rawAttributes.isRemoved ? { isRemoved: false } : {});

  router.get("/", handle(async (req) => {
    if (list) return list(req);
    const where = baseWhere(req);
    if (req.query.search && searchFields.length) where[Op.or] = searchFields.map((f) => ({ [f]: { [Op.like]: `%${req.query.search}%` } }));
    filterFields.forEach((f) => { if (req.query[f] !== undefined && req.query[f] !== "") where[f] = req.query[f]; });
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const { rows, count } = await Model(req).findAndCountAll({ where, include: include?.(pod(req.sequelize)), order, limit, offset: (page - 1) * limit, distinct: true });
    return { data: rows, total: count, page, limit };
  }));

  const find = async (req) => {
    const record = await Model(req).findOne({ where: { id: req.params.id, ...baseWhere(req) }, include: include?.(pod(req.sequelize)) });
    need(record, `${label} not found`, 404);
    return record;
  };

  router.get("/:id", handle(async (req) => ({ data: await find(req) })));

  router.post("/", handle(async (req) => {
    let body = pick(req.body);
    if (validate) { const message = await validate(req, body); need(!message, message); }
    if (beforeSave) body = (await beforeSave(req, body)) || body;
    if ("isActive" in req.body) body.isActive = Boolean(req.body.isActive);
    const record = await Model(req).create(body);
    await writeAudit(req, "create", modelName, record.id, null, plain(record));
    return { status: 201, message: `${label} created`, data: record };
  }));

  router.put("/:id", handle(async (req) => {
    const record = await find(req);
    const refused = guard?.(req, record, "update");
    need(!refused, refused, 403);
    let body = pick(req.body);
    if (validate) { const message = await validate(req, body, record); need(!message, message); }
    if (beforeSave) body = (await beforeSave(req, body, record)) || body;
    if ("isActive" in req.body && record.isActive !== undefined) body.isActive = Boolean(req.body.isActive);
    const before = plain(record);
    await record.update(body);
    await writeAudit(req, "update", modelName, record.id, before, plain(record));
    return { message: `${label} updated`, data: record };
  }));

  router.delete("/:id", handle(async (req) => {
    const record = await find(req);
    const refused = guard?.(req, record, "delete");
    need(!refused, refused, 403);
    const before = plain(record);
    if (softDelete && record.isRemoved !== undefined) await record.update({ isRemoved: true });
    else await record.destroy();
    await writeAudit(req, "remove", modelName, record.id, before, null);
    return { message: `${label} removed` };
  }));

  return router;
};

// The actor recorded on events: staff user id, and the print partner for fulfilment logins.
const actorOf = async (req) => {
  const User = require("../models/user");
  const user = await User(req.sequelize).findByPk(req.user.userId, { attributes: ["id", "partnerId"], raw: true });
  return { type: user?.partnerId ? "partner" : "staff", id: req.user.userId, partnerId: user?.partnerId || null };
};

// Money in the admin UI is typed in rupees; the API stores paise. Accepts "599", "599.50" or a paise integer in *_paise.
const rupeesToPaise = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw Object.assign(new Error("Amounts must be positive numbers"), { status: 400 });
  return Math.round(n * 100);
};

module.exports = { adminCrud, actorOf, rupeesToPaise };
