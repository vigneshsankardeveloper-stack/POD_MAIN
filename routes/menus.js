const express = require("express");
const { Op } = require("sequelize");
const Menu = require("../models/menus");
const Role = require("../models/roles");
const MenuRoleAssociation = require("../models/menu_roles_association");
const { crudRouter } = require("../utils/crudRouter");
const { authenticateToken, requireMenuByMethod } = require("../middlewares/verification");

// Needs Menu Management access (read / write / delete by method). SUPER_ADMIN always has it.
// Menus are two levels: a parent (parentId null) and its submenus (parentId = the parent's id).
const ROUTE_PATTERN = /^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/;
const router = express.Router();
router.use(authenticateToken(), requireMenuByMethod("/menu-management"));

const validate = async (req, body, record) => {
  const name = typeof body.menuName === "string" ? body.menuName.trim() : record?.menuName;
  if (!name) return "Menu name is required";
  const route = record ? record.route : typeof body.route === "string" ? body.route.trim() : "";
  if (!record && !ROUTE_PATTERN.test(route)) return "Route must look like /inventory or /inventory/stock (lowercase, numbers, dashes)";
  if (!record) {
    const taken = await Menu(req.sequelize).findOne({ where: { route, isRemoved: false }, attributes: ["id"] });
    if (taken) return "Another menu already uses this route";
  }
  if ("parentId" in body && body.parentId !== null && body.parentId !== "") {
    const parentId = Number(body.parentId);
    if (record && parentId === record.id) return "A menu cannot be its own parent";
    const parent = await Menu(req.sequelize).findOne({ where: { id: parentId, isRemoved: false } });
    if (!parent) return "Parent menu not found";
    if (parent.parentId) return "Choose a top-level menu as the parent (only two levels)";
    if (record) {
      const children = await Menu(req.sequelize).count({ where: { parentId: record.id, isRemoved: false } });
      if (children) return "This menu has submenus, so it cannot become a submenu itself";
    }
  }
  return null;
};

// A new menu is opened to SUPER_ADMIN with full rights; other roles get it from Role Management.
const afterCreate = async (req, menu) => {
  const roles = await Role(req.sequelize).findAll({ where: { roleCode: ["SUPER_ADMIN"], isRemoved: false }, raw: true });
  for (const role of roles) {
    await MenuRoleAssociation(req.sequelize).create({ menuId: menu.id, roleId: role.id, isReadable: true, isWritable: true, isDeletable: true, isActive: true, isRemoved: false });
  }
};

// Removing a parent needs its submenus gone first.
router.delete("/:id", async (req, res, next) => {
  const children = await Menu(req.sequelize).count({ where: { parentId: Number(req.params.id), isRemoved: false } });
  if (children) return res.status(400).json({ status: 400, message: "Remove or move this menu's submenus first" });
  return next();
});

router.use(crudRouter(Menu, "Menu", {
  searchField: "menuName",
  validate,
  afterCreate,
  guard: (req, menu, action, body = {}) => {
    if (menu.route === "/menu-management" && (action === "delete" || body.isActive === false)) return "Menu Management cannot be turned off or removed";
    if ("route" in body && body.route !== menu.route) return "The route cannot be changed";
    return null;
  },
}));

module.exports = router;
