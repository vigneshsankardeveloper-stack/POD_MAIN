import { DataTypes, type Sequelize } from "sequelize";
import type { AnyModel } from "../types";
import { withAudit } from "../utils/audit";

// withAudit adds isActive, isRemoved, createdBy, updatedBy, removedAt, removedBy.
// createdAt and updatedAt come from Sequelize timestamps.

export default (sequelize: Sequelize): AnyModel =>
  sequelize.models.Menu ||
  sequelize.define("Menu", withAudit({
    menuId: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    menuName: { type: DataTypes.STRING(100), allowNull: false },
    route: { type: DataTypes.STRING(200), allowNull: false },
    icon: { type: DataTypes.STRING(100) },
    parentMenuId: { type: DataTypes.INTEGER },
    sortOrder: { type: DataTypes.INTEGER, defaultValue: 0 },
  }), { tableName: "menus" });
