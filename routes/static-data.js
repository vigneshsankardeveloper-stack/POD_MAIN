const express = require("express");
const Role = require("../models/roles");
const { authenticateToken, isSuperAdmin } = require("../middlewares/verification");

const router = express.Router();

router.get("/roles", authenticateToken(), async (req, res) => {
  try {
    // Only a Super Admin may give the Super Admin role, so others do not see it as an option.
    const roles = (await Role(req.sequelize).findAll({ where: { isActive: true, isRemoved: false } }))
      .filter((role) => isSuperAdmin(req) || role.roleCode !== "SUPER_ADMIN");
    return res.status(200).json({ status: 200, data: roles });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

// Departments a user can belong to (stored as text on users.department).
const DEPARTMENTS = [
  "Administration",
  "Design",
  "Production",
  "Printing",
  "Quality Check",
  "Fulfilment & Shipping",
  "Customer Support",
  "Marketing",
  "Finance",
  "Operations",
];

router.get("/departments", authenticateToken(), async (req, res) => {
  return res.status(200).json({ status: 200, data: DEPARTMENTS });
});

router.get("/order-statuses", authenticateToken(), async (req, res) => {
  return res.status(200).json({
    status: 200,
    data: Object.keys(require("../services/stateMachines").MACHINES.unit),
  });
});

module.exports = router;
module.exports.DEPARTMENTS = DEPARTMENTS;
