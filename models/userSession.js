const { DataTypes } = require("sequelize");
const { withAudit } = require("../utils/audit");

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

module.exports = (sequelize) =>
  sequelize.models.UserSession ||
  sequelize.define("UserSession", withAudit({
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    token: { type: DataTypes.TEXT, allowNull: false },
    device: { type: DataTypes.STRING(100) },
    userAgent: { type: DataTypes.STRING(500) },
  }), { tableName: "userSessions" });
