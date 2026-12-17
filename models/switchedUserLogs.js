const { DataTypes } = require("sequelize");
const { withAudit } = require("../utils/audit");

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

module.exports = (sequelize) =>
  sequelize.models.SwitchedUserLog ||
  sequelize.define("SwitchedUserLog", withAudit({
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    originalUserId: { type: DataTypes.INTEGER, allowNull: false },
    switchedToUserId: { type: DataTypes.INTEGER, allowNull: false },
    ip: { type: DataTypes.STRING(100) },
    userAgent: { type: DataTypes.STRING(500) },
  }), { tableName: "switchedUserLogs" });
