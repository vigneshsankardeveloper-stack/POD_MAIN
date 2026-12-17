const express = require("express");
const Menu = require("../models/menus");
const MenuRoleAssociation = require("../models/menu_roles_association");
const { authenticateToken, isSuperAdmin } = require("../middlewares/verification");

const router = express.Router();

// Menus the logged-in role can read, with read/write/delete flags and parentId (the sidebar nests submenus).
// SUPER_ADMIN gets every active menu with full rights. A readable submenu also brings in its parent.
router.get("/get-menu", authenticateToken(), async (req, res) => {
  try {
    const menus = await Menu(req.sequelize).findAll({ where: { isActive: true, isRemoved: false }, order: [["sortOrder", "ASC"], ["id", "ASC"]], raw: true });
    let byMenuId;
    if (isSuperAdmin(req)) {
      byMenuId = Object.fromEntries(menus.map((m) => [m.id, { isReadable: 1, isWritable: 1, isDeletable: 1 }]));
    } else {
      const permissions = await MenuRoleAssociation(req.sequelize).findAll({
        where: { roleId: req.user.roleId, isReadable: true, isActive: true, isRemoved: false },
        raw: true,
      });
      byMenuId = Object.fromEntries(permissions.map((row) => [row.menuId, row]));
      menus.forEach((m) => {
        if (byMenuId[m.id] && m.parentId && !byMenuId[m.parentId]) byMenuId[m.parentId] = { isReadable: 1, isWritable: 0, isDeletable: 0 };
      });
    }
    const data = menus.filter((m) => byMenuId[m.id]).map((menu) => ({
      ...menu,
      isReadable: !!byMenuId[menu.id].isReadable,
      isWritable: !!byMenuId[menu.id].isWritable,
      isDeletable: !!byMenuId[menu.id].isDeletable,
    }));
    return res.status(200).json({ status: 200, data });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

module.exports = router;
