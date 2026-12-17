const { DataTypes } = require("sequelize");
const { withAudit } = require("../utils/audit");

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

module.exports = (sequelize) =>
  sequelize.models.Role ||
  sequelize.define("Role", withAudit({
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    roleCode: { type: DataTypes.STRING(50), allowNull: false, unique: true },
    roleName: { type: DataTypes.STRING(100), allowNull: false },
  }), { tableName: "roles" });
