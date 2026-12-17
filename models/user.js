const { DataTypes } = require("sequelize");
const { withAudit } = require("../utils/audit");

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

module.exports = (sequelize) =>
  sequelize.models.User ||
  sequelize.define("User", withAudit({
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userName: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    department: { type: DataTypes.STRING(100) },
    name: { type: DataTypes.STRING(150), allowNull: false },
    email: { type: DataTypes.STRING(150) },
    phone: { type: DataTypes.STRING(20) },
    dateOfBirth: { type: DataTypes.DATEONLY },
    password: { type: DataTypes.STRING(64), allowNull: false },
    roleId: { type: DataTypes.INTEGER, allowNull: false },
    partnerId: { type: DataTypes.INTEGER }, // print partner, for fulfilment logins (sql/007)
    verificationCode: { type: DataTypes.STRING(20) },
    expirationTime: { type: DataTypes.DATE },
    isVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
  }), { tableName: "users" });
