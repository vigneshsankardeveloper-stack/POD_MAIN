const express = require("express");
const { authenticateToken } = require("../middlewares/verification");
const { notRemoved } = require("./audit");

// Set by the server (utils/audit.js), never taken from the request body.
const PROTECTED_FIELDS = ["id", "isRemoved", "createdAt", "createdBy", "updatedAt", "updatedBy", "removedAt", "removedBy"];
const writableBody = (body = {}) =>
  Object.fromEntries(Object.entries(body).filter(([key]) => !PROTECTED_FIELDS.includes(key)));

// Builds list / get / create / update / delete routes for a model factory.
// Removed rows (isRemoved = 1) are hidden; delete is a soft remove.
// Options: scope(req) -> extra where for every lookup (rows outside it act as not found);
// validate(req, body, record?) -> error message for a bad create/update body; afterCreate(req, record) runs after a create.
// guard(req, record, action) -> error message to refuse an update ("update") or remove ("delete").
const crudRouter = (modelFactory, label, { searchField, scope = () => ({}), guard = () => null, validate = async () => null, afterCreate = async () => {} } = {}) => {
  const router = express.Router();
  const { Op } = require("sequelize");

  router.get("/", authenticateToken(), async (req, res) => {
    try {
      const page = Math.max(Number(req.query.page) || 1, 1);
      const limit = Math.min(Number(req.query.limit) || 20, 100);
      const where = { ...notRemoved, ...scope(req) };
      if (req.query.isActive === "true" || req.query.isActive === "false") where.isActive = req.query.isActive === "true";
      if (searchField && req.query.search) {
        where[searchField] = { [Op.like]: `%${req.query.search}%` };
      }
      const { rows, count } = await modelFactory(req.sequelize).findAndCountAll({
        where,
        limit,
        offset: (page - 1) * limit,
        order: [["id", "DESC"]],
      });
      return res.status(200).json({ status: 200, data: rows, total: count, page, limit });
    } catch (error) {
      return res.status(500).json({ status: 500, message: error.message });
    }
  });

  router.get("/:id", authenticateToken(), async (req, res) => {
    try {
      const record = await modelFactory(req.sequelize).findOne({ where: { id: req.params.id, ...notRemoved, ...scope(req) } });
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
      const record = await modelFactory(req.sequelize).create(writableBody(req.body));
      await afterCreate(req, record);
      return res.status(201).json({ status: 201, message: `${label} created`, data: record });
    } catch (error) {
      return res.status(400).json({ status: 400, message: error.message });
    }
  });

  router.put("/:id", authenticateToken(), async (req, res) => {
    try {
      const record = await modelFactory(req.sequelize).findOne({ where: { id: req.params.id, ...notRemoved, ...scope(req) } });
      if (!record) return res.status(404).json({ status: 404, message: `${label} not found` });
      const refused = guard(req, record, "update", req.body);
      if (refused) return res.status(403).json({ status: 403, message: refused });
      const invalid = await validate(req, req.body, record);
      if (invalid) return res.status(400).json({ status: 400, message: invalid });
      await record.update(writableBody(req.body));
      return res.status(200).json({ status: 200, message: `${label} updated`, data: record });
    } catch (error) {
      return res.status(400).json({ status: 400, message: error.message });
    }
  });

  router.delete("/:id", authenticateToken(), async (req, res) => {
    try {
      // Soft remove: the audit hook sets removedAt, removedBy and isActive = false.
      const record = await modelFactory(req.sequelize).findOne({ where: { id: req.params.id, ...notRemoved, ...scope(req) } });
      if (!record) return res.status(404).json({ status: 404, message: `${label} not found` });
      const refused = guard(req, record, "delete");
      if (refused) return res.status(403).json({ status: 403, message: refused });
      await record.update({ isRemoved: true });
      return res.status(200).json({ status: 200, message: `${label} removed` });
    } catch (error) {
      return res.status(500).json({ status: 500, message: error.message });
    }
  });

  return router;
};

module.exports = { crudRouter };
