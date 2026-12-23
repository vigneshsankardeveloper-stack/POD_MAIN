// List / get / create / update / remove routes for a POD model, guarded by a menu's role flags
// (requireMenuByMethod) and written to the audit log. Like utils/crudRouter.ts, but with a field whitelist,
// a validate hook and audit entries, which every admin mutation needs (F-81).
import type { Actor, Req } from "../types";
import express from "express";
import { Op } from "sequelize";
import { authenticateToken, requireMenuByMethod } from "../middlewares/verification";
import { pod, type PodModels } from "../models/pod";
import { handle, need, writeAudit, plain, keyName, keyOf } from "../services/platform";
import User from "../models/user";

// fields: writable keys. validate(req, body, record) -> throws/returns message. include(m) -> include for list/get.
// searchFields: columns `?search=` matches. filterFields: columns that `?field=value` filters on.
// beforeSave(req, body, record) can adjust the body. guard(req, record, action) -> message to refuse.
interface AdminCrudOptions {
  route: string;
  label: string;
  fields: string[];
  searchFields?: string[];
  filterFields?: string[];
  validate?: (req: Req, body: any, record?: any) => string | null | undefined | Promise<string | null | undefined>;
  include?: (m: PodModels) => any[];
  order?: [string, "ASC" | "DESC"][];
  beforeSave?: (req: Req, body: any, record?: any) => any;
  guard?: (req: Req, record: any, action: "update" | "delete") => string | null | undefined;
  softDelete?: boolean;
  list?: (req: Req) => unknown;
}

const adminCrud = (modelName: keyof PodModels, { route, label, fields, searchFields = [], filterFields = [], validate, include, order, beforeSave, guard, softDelete = true, list }: AdminCrudOptions) => {
  const router = express.Router();
  router.use(authenticateToken(), requireMenuByMethod(route));
  const Model = (req: Req) => pod(req.sequelize)[modelName];
  const pick = (body: any): Record<string, any> => Object.fromEntries(fields.filter((f) => f in body).map((f) => [f, body[f] === "" ? null : body[f]]));
  const baseWhere = (req: Req): Record<string | symbol, any> => (Model(req).rawAttributes.isRemoved ? { isRemoved: false } : {});

  router.get("/", handle(async (req) => {
    if (list) return list(req);
    const where = baseWhere(req);
    if (req.query.search && searchFields.length) where[Op.or] = searchFields.map((f) => ({ [f]: { [Op.like]: `%${req.query.search}%` } }));
    filterFields.forEach((f) => { if (req.query[f] !== undefined && req.query[f] !== "") where[f] = req.query[f]; });
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const { rows, count } = await Model(req).findAndCountAll({ where, include: include?.(pod(req.sequelize)), order: order || [[keyName(Model(req)), "DESC"]], limit, offset: (page - 1) * limit, distinct: true });
    return { data: rows, total: count, page, limit };
  }));

  const find = async (req: Req) => {
    const record = await Model(req).findOne({ where: { [keyName(Model(req))]: req.params.id, ...baseWhere(req) }, include: include?.(pod(req.sequelize)) });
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
    await writeAudit(req, "create", modelName, keyOf(record), null, plain(record));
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
    await writeAudit(req, "update", modelName, keyOf(record), before, plain(record));
    return { message: `${label} updated`, data: record };
  }));

  router.delete("/:id", handle(async (req) => {
    const record = await find(req);
    const refused = guard?.(req, record, "delete");
    need(!refused, refused, 403);
    const before = plain(record);
    if (softDelete && record.isRemoved !== undefined) await record.update({ isRemoved: true });
    else await record.destroy();
    await writeAudit(req, "remove", modelName, keyOf(record), before, null);
    return { message: `${label} removed` };
  }));

  return router;
};

// The actor recorded on events: staff userId, and the print partner for fulfilment logins.
const actorOf = async (req: Req): Promise<Actor & { printPartnerId: number | null }> => {
  const user = await User(req.sequelize).findByPk(req.user.userId, { attributes: ["userId", "printPartnerId"], raw: true });
  return { type: user?.printPartnerId ? "partner" : "staff", id: req.user.userId, printPartnerId: user?.printPartnerId || null };
};

// Money in the admin UI is typed in rupees; the API stores paise. Accepts "599", "599.50" or a paise integer in *_paise.
const rupeesToPaise = (value: any): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw Object.assign(new Error("Amounts must be positive numbers"), { status: 400 });
  return Math.round(n * 100);
};

export { adminCrud, actorOf, rupeesToPaise };
