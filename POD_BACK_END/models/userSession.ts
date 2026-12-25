import { DataTypes, type Sequelize } from "sequelize";
import type { AnyModel } from "../types";
import { withAudit } from "../utils/audit";

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

export default (sequelize: Sequelize): AnyModel =>
  sequelize.models.UserSession ||
  sequelize.define("UserSession", withAudit({
    userSessionId: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    token: { type: DataTypes.TEXT, allowNull: false },
    device: { type: DataTypes.STRING(100) },
    userAgent: { type: DataTypes.STRING(500) },
  }), { tableName: "userSessions" });
