// Registers every model on the connection and creates missing tables.
// Audit columns missing from existing tables are added automatically (utils/audit.ts);
// other schema changes to existing tables go in sql/ as ALTER scripts.
import type { Sequelize } from "sequelize";
import { addMissingAuditColumns } from "./audit";
import { pod } from "../models/pod";
import rolesModel from "../models/roles";
import userModel from "../models/user";
import userSessionModel from "../models/userSession";
import switchedUserLogsModel from "../models/switchedUserLogs";
import menusModel from "../models/menus";
import menuRolesAssociationModel from "../models/menu_roles_association";
import notificationsModel from "../models/notifications";
const factories = [
  rolesModel,
  userModel,
  userSessionModel,
  switchedUserLogsModel,
  menusModel,
  menuRolesAssociationModel,
  notificationsModel,
];

const syncModels = async (sequelize: Sequelize) => {
  factories.forEach((factory) => factory(sequelize));
  pod(sequelize); // POD domain models (models/pod)
  await sequelize.sync();
  await addMissingAuditColumns(sequelize);
};

export { syncModels };
