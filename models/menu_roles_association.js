const { DataTypes } = require("sequelize");
const { withAudit } = require("../utils/audit");

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

module.exports = (sequelize) =>
  sequelize.models.MenuRoleAssociation ||
  sequelize.define("MenuRoleAssociation", withAudit({
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    menuId: { type: DataTypes.INTEGER, allowNull: false },
    roleId: { type: DataTypes.INTEGER, allowNull: false },
    isReadable: { type: DataTypes.BOOLEAN, defaultValue: true },
    isWritable: { type: DataTypes.BOOLEAN, defaultValue: false },
    isDeletable: { type: DataTypes.BOOLEAN, defaultValue: false },
  }), { tableName: "menu_roles_association" });
