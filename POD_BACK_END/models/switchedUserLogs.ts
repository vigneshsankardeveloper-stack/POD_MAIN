import { DataTypes, type Sequelize } from "sequelize";
import type { AnyModel } from "../types";
import { withAudit } from "../utils/audit";

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

export default (sequelize: Sequelize): AnyModel =>
  sequelize.models.SwitchedUserLog ||
  sequelize.define("SwitchedUserLog", withAudit({
    switchedUserLogId: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    originalUserId: { type: DataTypes.INTEGER, allowNull: false },
    switchedToUserId: { type: DataTypes.INTEGER, allowNull: false },
    ip: { type: DataTypes.STRING(100) },
    userAgent: { type: DataTypes.STRING(500) },
  }), { tableName: "switchedUserLogs" });
