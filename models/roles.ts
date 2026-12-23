import { DataTypes, type Sequelize } from "sequelize";
import type { AnyModel } from "../types";
import { withAudit } from "../utils/audit";

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

export default (sequelize: Sequelize): AnyModel =>
  sequelize.models.Role ||
  sequelize.define("Role", withAudit({
    roleId: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    roleCode: { type: DataTypes.STRING(50), allowNull: false, unique: true },
    roleName: { type: DataTypes.STRING(100), allowNull: false },
  }), { tableName: "roles" });
