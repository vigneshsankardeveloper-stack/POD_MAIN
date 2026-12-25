import type { ModelAttributes, ModelOptions, Sequelize } from "sequelize";
import type { AnyModel } from "../../types";

// define(name, table, attributes) for one connection; a model that is already registered is reused.
export const definer = (sequelize: Sequelize) =>
  (name: string, table: string, attributes: ModelAttributes, options: ModelOptions = {}): AnyModel =>
    sequelize.models[name] || sequelize.define(name, attributes, { tableName: table, ...options });
