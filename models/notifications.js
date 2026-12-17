const { DataTypes } = require("sequelize");
const { withAudit } = require("../utils/audit");

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

module.exports = (sequelize) =>
  sequelize.models.Notification ||
  sequelize.define("Notification", withAudit({
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false },
    message: { type: DataTypes.TEXT },
    link: { type: DataTypes.STRING(300) },
    isRead: { type: DataTypes.BOOLEAN, defaultValue: false },
  }), { tableName: "notifications" });
