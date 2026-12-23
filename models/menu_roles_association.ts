import { DataTypes, type Sequelize } from "sequelize";
import type { AnyModel } from "../types";
import { withAudit } from "../utils/audit";

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

export default (sequelize: Sequelize): AnyModel =>
  sequelize.models.MenuRoleAssociation ||
  sequelize.define("MenuRoleAssociation", withAudit({
    menuRoleAssociationId: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    menuId: { type: DataTypes.INTEGER, allowNull: false },
    roleId: { type: DataTypes.INTEGER, allowNull: false },
    isReadable: { type: DataTypes.BOOLEAN, defaultValue: true },
    isWritable: { type: DataTypes.BOOLEAN, defaultValue: false },
    isDeletable: { type: DataTypes.BOOLEAN, defaultValue: false },
  }), { tableName: "menu_roles_association" });
