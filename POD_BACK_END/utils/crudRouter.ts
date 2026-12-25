import type { Sequelize } from "sequelize";
import type { AnyModel, Req } from "../types";
import express from "express";
import { authenticateToken } from "../middlewares/verification";
import { notRemoved } from "./audit";
import { plain, writeAudit, keyName, keyOf } from "../services/platform";
import { Op } from "sequelize";

// Set by the server (utils/audit.ts), never taken from the request body.
const PROTECTED_FIELDS = ["isRemoved", "createdAt", "createdBy", "updatedAt", "updatedBy", "removedAt", "removedBy"];
// The primary key (<table>Id) is never written from the body either.
const writableBody = (model: AnyModel, body = {}) =>
  Object.fromEntries(Object.entries(body).filter(([key]) => !PROTECTED_FIELDS.includes(key) && key !== keyName(model)));

// Builds list / get / create / update / delete routes for a model factory.
// Removed rows (isRemoved = 1) are hidden; delete is a soft remove. Every change is written to the audit log.
// Options: scope(req) -> extra where for every lookup (rows outside it act as not found);
// validate(req, body, record?) -> error message for a bad create/update body; afterCreate(req, record) runs after a create.
// guard(req, record, action) -> error message to refuse an update ("update") or remove ("delete").
interface CrudOptions {
  searchField?: string;
  scope?: (req: Req) => Record<string, any>;
  guard?: (req: Req, record: any, action: "update" | "delete", body?: any) => string | null | undefined;
  validate?: (req: Req, body: any, record?: any) => Promise<string | null | undefined>;
  afterCreate?: (req: Req, record: any) => Promise<void>;
}

const crudRouter = (modelFactory: (sequelize: Sequelize) => AnyModel, label: string, { searchField, scope = () => ({}), guard = () => null, validate = async () => null, afterCreate = async () => {} }: CrudOptions = {}) => {
  const router = express.Router();

  router.get("/", authenticateToken(), async (req, res) => {
    try {
      const page = Math.max(Number(req.query.page) || 1, 1);
      const limit = Math.min(Number(req.query.limit) || 20, 100);
      const where: Record<string, any> = { ...notRemoved, ...scope(req) };
      if (req.query.isActive === "true" || req.query.isActive === "false") where.isActive = req.query.isActive === "true";
      if (searchField && req.query.search) {
        where[searchField] = { [Op.like]: `%${req.query.search}%` };
      }
      const { rows, count } = await modelFactory(req.sequelize).findAndCountAll({
        where,
        limit,
        offset: (page - 1) * limit,
        order: [[keyName(modelFactory(req.sequelize)), "DESC"]],
      });
      return res.status(200).json({ status: 200, data: rows, total: count, page, limit });
    } catch (error) {
      return res.status(500).json({ status: 500, message: error.message });
    }
  });

  router.get("/:id", authenticateToken(), async (req, res) => {
    try {
      const record = await modelFactory(req.sequelize).findOne({ where: { [keyName(modelFactory(req.sequelize))]: req.params.id, ...notRemoved, ...scope(req) } });
      if (!record) return res.status(404).json({ status: 404, message: `${label} not found` });
      return res.status(200).json({ status: 200, data: record });
    } catch (error) {
      return res.status(500).json({ status: 500, message: error.message });
    }
  });

  router.post("/", authenticateToken(), async (req, res) => {
    try {
      const invalid = await validate(req, req.body);
      if (invalid) return res.status(400).json({ status: 400, message: invalid });
      const record = await modelFactory(req.sequelize).create(writableBody(modelFactory(req.sequelize), req.body));
      await afterCreate(req, record);
      await writeAudit(req, "create", label, keyOf(record), null, plain(record));
      return res.status(201).json({ status: 201, message: `${label} created`, data: record });
    } catch (error) {
      return res.status(400).json({ status: 400, message: error.message });
    }
  });

  router.put("/:id", authenticateToken(), async (req, res) => {
    try {
      const record = await modelFactory(req.sequelize).findOne({ where: { [keyName(modelFactory(req.sequelize))]: req.params.id, ...notRemoved, ...scope(req) } });
      if (!record) return res.status(404).json({ status: 404, message: `${label} not found` });
      const refused = guard(req, record, "update", req.body);
      if (refused) return res.status(403).json({ status: 403, message: refused });
      const invalid = await validate(req, req.body, record);
      if (invalid) return res.status(400).json({ status: 400, message: invalid });
      const before = plain(record);
      await record.update(writableBody(modelFactory(req.sequelize), req.body));
      await writeAudit(req, "update", label, keyOf(record), before, plain(record));
      return res.status(200).json({ status: 200, message: `${label} updated`, data: record });
    } catch (error) {
      return res.status(400).json({ status: 400, message: error.message });
    }
  });

  router.delete("/:id", authenticateToken(), async (req, res) => {
    try {
      // Soft remove: the audit hook sets removedAt, removedBy and isActive = false.
      const record = await modelFactory(req.sequelize).findOne({ where: { [keyName(modelFactory(req.sequelize))]: req.params.id, ...notRemoved, ...scope(req) } });
      if (!record) return res.status(404).json({ status: 404, message: `${label} not found` });
      const refused = guard(req, record, "delete");
      if (refused) return res.status(403).json({ status: 403, message: refused });
      const before = plain(record);
      await record.update({ isRemoved: true });
      await writeAudit(req, "remove", label, keyOf(record), before, null);
      return res.status(200).json({ status: 200, message: `${label} removed` });
    } catch (error) {
      return res.status(500).json({ status: 500, message: error.message });
    }
  });

  return router;
};

export { crudRouter };
