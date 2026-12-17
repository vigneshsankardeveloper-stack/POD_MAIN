// Registers every model on the connection and creates missing tables.
// Audit columns missing from existing tables are added automatically (utils/audit.js);
// other schema changes to existing tables go in sql/ as ALTER scripts.
const { addMissingAuditColumns } = require("./audit");
const { pod } = require("../models/pod");
const factories = [
  require("../models/roles"),
  require("../models/user"),
  require("../models/userSession"),
  require("../models/switchedUserLogs"),
  require("../models/menus"),
  require("../models/menu_roles_association"),
  require("../models/notifications"),
];

const syncModels = async (sequelize) => {
  factories.forEach((factory) => factory(sequelize));
  pod(sequelize); // POD domain models (models/pod)
  await sequelize.sync();
  await addMissingAuditColumns(sequelize);
};

module.exports = { syncModels };
