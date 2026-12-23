import express from "express";
import Menu from "../models/menus";
import MenuRoleAssociation from "../models/menu_roles_association";
import { authenticateToken } from "../middlewares/verification";

const router = express.Router();

// The sidebar menus: exactly the rows in menu_roles_association that the logged-in role can read, for every role
// (Super Admin included), with each row's read/write/delete flags. A group shows only if the role has a row for it;
// the sidebar nests submenus by parentMenuId.
router.get("/get-menu", authenticateToken(), async (req, res) => {
  try {
    const permissions = await MenuRoleAssociation(req.sequelize).findAll({
      where: { roleId: req.user.roleId, isReadable: true, isActive: true, isRemoved: false },
      raw: true,
    });
    const byMenuId = Object.fromEntries(permissions.map((row) => [row.menuId, row]));
    const menus = await Menu(req.sequelize).findAll({
      where: { menuId: Object.keys(byMenuId).map(Number), isActive: true, isRemoved: false },
      order: [["sortOrder", "ASC"], ["menuId", "ASC"]],
      raw: true,
    });
    const data = menus.map((menu) => ({
      ...menu,
      isReadable: !!byMenuId[menu.menuId].isReadable,
      isWritable: !!byMenuId[menu.menuId].isWritable,
      isDeletable: !!byMenuId[menu.menuId].isDeletable,
    }));
    return res.status(200).json({ status: 200, data });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

export default router;
