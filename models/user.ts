import { DataTypes, type Sequelize } from "sequelize";
import type { AnyModel } from "../types";
import { withAudit } from "../utils/audit";

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

export default (sequelize: Sequelize): AnyModel =>
  sequelize.models.User ||
  sequelize.define("User", withAudit({
    userId: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userName: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    department: { type: DataTypes.STRING(100) },
    name: { type: DataTypes.STRING(150), allowNull: false },
    email: { type: DataTypes.STRING(150) },
    phone: { type: DataTypes.STRING(20) },
    dateOfBirth: { type: DataTypes.DATEONLY },
    photoKey: { type: DataTypes.STRING(300) }, // "users/<file>", see utils/userPhotos.ts (sql/010)
    password: { type: DataTypes.STRING(64), allowNull: false },
    roleId: { type: DataTypes.INTEGER, allowNull: false },
    printPartnerId: { type: DataTypes.INTEGER }, // print partner, for fulfilment logins (sql/007)
    verificationCode: { type: DataTypes.STRING(20) },
    expirationTime: { type: DataTypes.DATE },
    isVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
  }), { tableName: "users" });
