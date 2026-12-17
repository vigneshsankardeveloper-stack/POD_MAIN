const { DataTypes } = require("sequelize");
const { withAudit } = require("../utils/audit");

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

module.exports = (sequelize) =>
  sequelize.models.Menu ||
  sequelize.define("Menu", withAudit({
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    menuName: { type: DataTypes.STRING(100), allowNull: false },
    route: { type: DataTypes.STRING(200), allowNull: false },
    icon: { type: DataTypes.STRING(100) },
    parentId: { type: DataTypes.INTEGER },
    sortOrder: { type: DataTypes.INTEGER, defaultValue: 0 },
  }), { tableName: "menus" });
