import type { Req } from "../types";
import express from "express";
import { Op } from "sequelize";
import Menu from "../models/menus";
import Role from "../models/roles";
import MenuRoleAssociation from "../models/menu_roles_association";
import { crudRouter } from "../utils/crudRouter";
import { authenticateToken, requireMenuByMethod } from "../middlewares/verification";

// Needs Menu Management access (read / write / delete by method). SUPER_ADMIN always has it.
// Menus are two levels: a parent (parentMenuId null) and its submenus (parentMenuId = the parent's menuId).
const ROUTE_PATTERN = /^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/;
const router = express.Router();
router.use(authenticateToken(), requireMenuByMethod("/menu-management"));

const validate = async (req: Req, body: any, record: any) => {
  const name = typeof body.menuName === "string" ? body.menuName.trim() : record?.menuName;
  if (!name) return "Menu name is required";
  const route = record ? record.route : typeof body.route === "string" ? body.route.trim() : "";
  if (!record && !ROUTE_PATTERN.test(route)) return "Route must look like /inventory or /inventory/stock (lowercase, numbers, dashes)";
  if (!record) {
    const taken = await Menu(req.sequelize).findOne({ where: { route, isRemoved: false }, attributes: ["menuId"] });
    if (taken) return "Another menu already uses this route";
  }
  if ("parentMenuId" in body && body.parentMenuId !== null && body.parentMenuId !== "") {
    const parentMenuId = Number(body.parentMenuId);
    if (record && parentMenuId === record.menuId) return "A menu cannot be its own parent";
    const parent = await Menu(req.sequelize).findOne({ where: { menuId: parentMenuId, isRemoved: false } });
    if (!parent) return "Parent menu not found";
    if (parent.parentMenuId) return "Choose a top-level menu as the parent (only two levels)";
    if (record) {
      const children = await Menu(req.sequelize).count({ where: { parentMenuId: record.menuId, isRemoved: false } });
      if (children) return "This menu has submenus, so it cannot become a submenu itself";
    }
  }
  return null;
};

// A new menu is opened to SUPER_ADMIN with full rights; other roles get it from Role Management.
const afterCreate = async (req: Req, menu: any) => {
  const roles = await Role(req.sequelize).findAll({ where: { roleCode: ["SUPER_ADMIN"], isRemoved: false }, raw: true });
  for (const role of roles) {
    await MenuRoleAssociation(req.sequelize).create({ menuId: menu.menuId, roleId: role.roleId, isReadable: true, isWritable: true, isDeletable: true, isActive: true, isRemoved: false });
  }
};

// Removing a parent needs its submenus gone first.
router.delete("/:id", async (req, res, next) => {
  const children = await Menu(req.sequelize).count({ where: { parentMenuId: Number(req.params.id), isRemoved: false } });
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

export default router;
