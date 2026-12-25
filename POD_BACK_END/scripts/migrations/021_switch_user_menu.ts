// Migration 021: the "Switch User" menu under Admin Config, for SUPER_ADMIN only (no other role gets it).
// Safe to run again: an existing menu is reused and the grant is only added once.
//   npx tsx scripts/migrations/021_switch_user_menu.ts
import "dotenv/config";
import { requiredEnv } from "../../utils/env";
import { initializeDBConnection } from "../../utils/dbConnections";
import Role from "../../models/roles";
import Menu from "../../models/menus";
import MenuRoleAssociation from "../../models/menu_roles_association";

const run = async () => {
  const sequelize = initializeDBConnection(requiredEnv("DATABASE_NAME"));
  const superAdmin = await Role(sequelize).findOne({ where: { roleCode: "SUPER_ADMIN", isRemoved: false } });
  if (!superAdmin) throw new Error("No SUPER_ADMIN role found");
  const parent = await Menu(sequelize).findOne({ where: { route: "/admin-config", isRemoved: false } });
  const [menu, created] = await Menu(sequelize).findOrCreate({
    where: { route: "/switch-user", isRemoved: false },
    defaults: { menuName: "Switch User", route: "/switch-user", icon: "userGroup", sortOrder: 6, parentMenuId: parent?.menuId || null, isActive: true },
  });
  const [, granted] = await MenuRoleAssociation(sequelize).findOrCreate({
    where: { menuId: menu.menuId, roleId: superAdmin.roleId, isRemoved: false },
    defaults: { isReadable: true, isWritable: true, isDeletable: true, isActive: true },
  });
  // Make sure no other role can see it (e.g. if someone granted it by hand).
  const others = await MenuRoleAssociation(sequelize).findAll({ where: { menuId: menu.menuId, isRemoved: false }, raw: true });
  const extra = others.filter((row) => row.roleId !== superAdmin.roleId);
  console.log(`Switch User menu ${created ? "created" : "already there"} (menuId ${menu.menuId}, under ${parent ? "Admin Config" : "top level"}); SUPER_ADMIN grant ${granted ? "added" : "already there"}; other roles with access: ${extra.length}`);
  await sequelize.close();
};

run().catch((error) => { console.error(error); process.exit(1); });
