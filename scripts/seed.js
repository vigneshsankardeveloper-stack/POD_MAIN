// Creates the roles, admin panel menus, their role permissions and a SUPER_ADMIN user.
// Safe to run again: existing rows are left as they are.
// Usage: npm run seed -- <userName> <password> <email> [phone] [name]
require("dotenv").config({ quiet: true });
const { createDatabaseIfMissing, initializeDBConnection } = require("../utils/dbConnections");
const { syncModels } = require("../utils/syncModels");
const { hashPassword } = require("../utils/hashings");
const Role = require("../models/roles");
const User = require("../models/user");
const Menu = require("../models/menus");
const MenuRoleAssociation = require("../models/menu_roles_association");

const ROLES = [
  { roleCode: "SUPER_ADMIN", roleName: "Super Admin" },
  { roleCode: "ADMIN", roleName: "Admin" },
];

// adminAccess: what the ADMIN role gets (null = no access). SUPER_ADMIN gets everything.
const MENUS = [
  { menuName: "Home", route: "/home", icon: "home", sortOrder: 1, adminAccess: { isReadable: true, isWritable: false, isDeletable: false } },
  { menuName: "User Management", route: "/user-management", icon: "users", sortOrder: 2, adminAccess: null },
  { menuName: "Role Management", route: "/role-management", icon: "shield", sortOrder: 3, adminAccess: null },
  { menuName: "Menu Management", route: "/menu-management", icon: "menu", sortOrder: 4, adminAccess: null },
];

const FULL_ACCESS = { isReadable: true, isWritable: true, isDeletable: true };

const run = async () => {
  const [userName, password, email, phone, name] = process.argv.slice(2);
  if (!userName || !password || password.length < 10 || !email) {
    console.error("Usage: npm run seed -- <userName> <password (10+ chars)> <email> [phone] [name]");
    process.exit(1);
  }

  await createDatabaseIfMissing(process.env.DATABASE_NAME);
  const sequelize = initializeDBConnection(process.env.DATABASE_NAME);
  await syncModels(sequelize);

  const roles = {};
  for (const role of ROLES) {
    const [row] = await Role(sequelize).findOrCreate({ where: { roleCode: role.roleCode }, defaults: role });
    roles[role.roleCode] = row;
  }

  for (const { adminAccess, ...menu } of MENUS) {
    const [row] = await Menu(sequelize).findOrCreate({ where: { route: menu.route }, defaults: menu });
    await MenuRoleAssociation(sequelize).findOrCreate({
      where: { menuId: row.id, roleId: roles.SUPER_ADMIN.id },
      defaults: FULL_ACCESS,
    });
    if (adminAccess) {
      await MenuRoleAssociation(sequelize).findOrCreate({
        where: { menuId: row.id, roleId: roles.ADMIN.id },
        defaults: adminAccess,
      });
    }
  }

  const [user, created] = await User(sequelize).findOrCreate({
    where: { userName },
    defaults: {
      name: name || userName,
      email: email.toLowerCase(),
      phone: phone || null,
      password: await hashPassword(password),
      roleId: roles.SUPER_ADMIN.id,
      isActive: true,
      isRemoved: false,
    },
  });
  console.log(created ? `Created SUPER_ADMIN ${user.userName}` : `User ${user.userName} already exists`);
  await sequelize.close();
};

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
