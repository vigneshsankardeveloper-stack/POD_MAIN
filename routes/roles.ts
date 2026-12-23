import type { Req } from "../types";
import express from "express";
import { Op } from "sequelize";
import Role from "../models/roles";
import Menu from "../models/menus";
import MenuRoleAssociation from "../models/menu_roles_association";
import { crudRouter } from "../utils/crudRouter";
import { writeAudit } from "../services/platform";
import { authenticateToken, requireMenuByMethod, isSuperAdmin } from "../middlewares/verification";

// Needs Role Management access (read / write / delete by method). SUPER_ADMIN always has it.
// Only SUPER_ADMIN sees or changes the SUPER_ADMIN role; it always keeps every permission and cannot be removed.
const ROUTE = "/role-management";
const router = express.Router();

router.use(authenticateToken(), requireMenuByMethod(ROUTE));

const findRole = (req: Req) =>
  Role(req.sequelize).findOne({
    where: { roleId: req.params.id, isRemoved: false, ...(isSuperAdmin(req) ? {} : { roleCode: { [Op.ne]: "SUPER_ADMIN" } }) },
  });

// Every active menu with this role's read / write (add + edit) / delete flags.
router.get("/:id/permissions", async (req, res) => {
  try {
    const role = await findRole(req);
    if (!role) return res.status(404).json({ status: 404, message: "Role not found" });
    const menus = await Menu(req.sequelize).findAll({ where: { isActive: true, isRemoved: false }, order: [["sortOrder", "ASC"], ["menuId", "ASC"]], raw: true });
    const grants = await MenuRoleAssociation(req.sequelize).findAll({ where: { roleId: role.roleId, isRemoved: false }, raw: true });
    const byMenu = Object.fromEntries(grants.map((g) => [g.menuId, g]));
    const all = role.roleCode === "SUPER_ADMIN";
    const data = menus.map((m) => {
      const g = byMenu[m.menuId];
      const on = (flag: any) => all || Boolean(g && g.isActive && g[flag]);
      return { menuId: m.menuId, parentMenuId: m.parentMenuId, menuName: m.menuName, route: m.route, icon: m.icon, isReadable: on("isReadable"), isWritable: on("isWritable"), isDeletable: on("isDeletable") };
    });
    return res.status(200).json({ status: 200, data, locked: all });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

// Body: { permissions: [{ menuId, isReadable, isWritable, isDeletable }] }. Write or delete implies read.
router.put("/:id/permissions", async (req, res) => {
  try {
    const role = await findRole(req);
    if (!role) return res.status(404).json({ status: 404, message: "Role not found" });
    if (role.roleCode === "SUPER_ADMIN") return res.status(400).json({ status: 400, message: "Super Admin always has every permission" });
    if (role.roleId === req.user.roleId) return res.status(400).json({ status: 400, message: "You cannot change your own role's permissions" });
    const list = Array.isArray(req.body.permissions) ? req.body.permissions : null;
    if (!list) return res.status(400).json({ status: 400, message: "permissions must be a list" });
    const menus = await Menu(req.sequelize).findAll({ where: { isRemoved: false }, attributes: ["menuId", "menuName"], raw: true });
    const menuNames = new Map<number, string>(menus.map((m) => [m.menuId, m.menuName]));
    // Audit entry: only the menus whose rights changed, e.g. { Orders: "view" } -> { Orders: "view, edit" }.
    const rights = (g: any) => (g?.isReadable && g.isActive ? ["view", g.isWritable && "edit", g.isDeletable && "delete"].filter(Boolean).join(", ") : "none");
    const before: Record<string, string> = {};
    const after: Record<string, string> = {};
    const Assoc = MenuRoleAssociation(req.sequelize);
    for (const p of list) {
      const menuId = Number(p.menuId);
      const menuName = menuNames.get(menuId);
      if (!menuName) continue;
      const isWritable = Boolean(p.isWritable);
      const isDeletable = Boolean(p.isDeletable);
      const isReadable = Boolean(p.isReadable) || isWritable || isDeletable;
      const existing = await Assoc.findOne({ where: { roleId: role.roleId, menuId, isRemoved: false } });
      const was = rights(existing);
      const now = rights({ isReadable, isWritable, isDeletable, isActive: true });
      if (was !== now) { before[menuName] = was; after[menuName] = now; }
      if (existing) await existing.update({ isReadable, isWritable, isDeletable, isActive: true });
      else if (isReadable) await Assoc.create({ roleId: role.roleId, menuId, isReadable, isWritable, isDeletable, isActive: true, isRemoved: false });
    }
    if (Object.keys(after).length) await writeAudit(req, "update_permissions", "Role", role.roleId, before, after);
    return res.status(200).json({ status: 200, message: "Permissions updated" });
  } catch (error) {
    return res.status(400).json({ status: 400, message: error.message });
  }
});

router.use(crudRouter(Role, "Role", {
  searchField: "roleName",
  scope: (req) => (isSuperAdmin(req) ? {} : { roleCode: { [Op.ne]: "SUPER_ADMIN" } }),
  guard: (req, role, action, body = {}) => {
    if (role.roleCode === "SUPER_ADMIN" && action === "delete") return "The Super Admin role cannot be removed";
    if (role.roleCode === "SUPER_ADMIN" && body.isActive === false) return "The Super Admin role is always active";
    if (role.roleId === req.user.roleId && action === "delete") return "You cannot remove your own role";
    if ("roleCode" in body && body.roleCode !== role.roleCode) return "The role code cannot be changed";
    return null;
  },
}));

export default router;
