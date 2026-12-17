// Audit columns every table has, and the hooks that fill them in.
//
//   isActive, isRemoved                  flags (removing = soft delete, the row stays)
//   createdAt, updatedAt                 set by Sequelize (timestamps)
//   createdBy, updatedBy                 id of the logged-in user who made the change
//   removedAt, removedBy                 set when isRemoved changes to true
//
// The logged-in user comes from authenticateToken(), which runs the rest of the
// request inside runAsUser(). Writes made outside a request (seed script, login
// before the user is known) leave the *By columns NULL.
const { AsyncLocalStorage } = require("async_hooks");
const { DataTypes } = require("sequelize");

const AUDIT_COLUMN_NAMES = ["isActive", "isRemoved", "createdBy", "updatedBy", "removedAt", "removedBy"];

const requestContext = new AsyncLocalStorage();

const runAsUser = (userId, callback) => requestContext.run({ userId: userId || null }, callback);
const currentUserId = () => requestContext.getStore()?.userId || null;

// Spread into every model's attributes: sequelize.define("X", withAudit({ ... }))
const withAudit = (attributes) => ({
  ...attributes,
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  isRemoved: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  createdBy: { type: DataTypes.INTEGER, allowNull: true },
  updatedBy: { type: DataTypes.INTEGER, allowNull: true },
  removedAt: { type: DataTypes.DATE, allowNull: true },
  removedBy: { type: DataTypes.INTEGER, allowNull: true },
});

const hasAudit = (model) => Boolean(model.rawAttributes.isRemoved && model.rawAttributes.updatedBy);

// Keeps removedAt/removedBy in step with isRemoved on a single row.
const stampRemoval = (instance, userId) => {
  if (!instance.changed("isRemoved")) return;
  if (instance.isRemoved) {
    instance.removedAt = new Date();
    instance.removedBy = userId;
    instance.isActive = false;
  } else {
    instance.removedAt = null;
    instance.removedBy = null;
  }
};

// Registered once per Sequelize connection; applies to every model on it.
const registerAuditHooks = (sequelize) => {
  if (sequelize.__auditHooks) return;
  sequelize.__auditHooks = true;

  sequelize.addHook("beforeCreate", (instance) => {
    if (!hasAudit(instance.constructor)) return;
    const userId = currentUserId();
    if (instance.createdBy == null) instance.createdBy = userId;
    if (instance.updatedBy == null) instance.updatedBy = userId;
  });

  sequelize.addHook("beforeBulkCreate", (instances, options) => {
    if (!instances.length || !hasAudit(instances[0].constructor)) return;
    const userId = currentUserId();
    instances.forEach((instance) => {
      if (instance.createdBy == null) instance.createdBy = userId;
      if (instance.updatedBy == null) instance.updatedBy = userId;
    });
    if (options.fields) options.fields.push("createdBy", "updatedBy");
  });

  // instance.update() / instance.save(): Sequelize also saves fields changed here.
  // { silent: true } (login code bookkeeping) leaves updatedAt/updatedBy alone.
  sequelize.addHook("beforeUpdate", (instance, options) => {
    if (!hasAudit(instance.constructor) || options.silent) return;
    const userId = currentUserId();
    instance.updatedBy = userId;
    stampRemoval(instance, userId);
  });

  // Model.update({ ... }, { where }): no instances, so edit the values being written.
  sequelize.addHook("beforeBulkUpdate", (options) => {
    if (!hasAudit(options.model)) return;
    const userId = currentUserId();
    const extra = { updatedBy: userId };
    if (options.attributes.isRemoved === true) {
      Object.assign(extra, { removedAt: new Date(), removedBy: userId, isActive: false });
    } else if (options.attributes.isRemoved === false) {
      Object.assign(extra, { removedAt: null, removedBy: null });
    }
    Object.assign(options.attributes, extra);
    if (options.fields) options.fields.push(...Object.keys(extra));
  });
};

// sequelize.sync() creates missing tables but never adds columns to existing ones.
// This adds any missing audit column (and createdAt/updatedAt) to existing tables.
const addMissingAuditColumns = async (sequelize) => {
  const queryInterface = sequelize.getQueryInterface();
  const added = [];
  for (const model of Object.values(sequelize.models)) {
    if (!hasAudit(model)) continue;
    const table = model.getTableName();
    const existing = await queryInterface.describeTable(table);
    for (const column of [...AUDIT_COLUMN_NAMES, "createdAt", "updatedAt"]) {
      if (existing[column] || !model.rawAttributes[column]) continue;
      const { type, allowNull, defaultValue } = model.rawAttributes[column];
      const definition = { type, allowNull: allowNull !== false };
      if (defaultValue !== undefined) {
        definition.defaultValue = defaultValue;
        definition.allowNull = false;
      }
      if (column === "createdAt" || column === "updatedAt") {
        definition.allowNull = false;
        definition.defaultValue = sequelize.literal("CURRENT_TIMESTAMP");
      }
      await queryInterface.addColumn(table, column, definition);
      added.push(`${table}.${column}`);
    }
  }
  if (added.length) console.log(`  Added audit columns: ${added.join(", ")}`);
  return added;
};

// Rows that are not removed: spread into a where clause.
const notRemoved = { isRemoved: false };

module.exports = {
  AUDIT_COLUMN_NAMES,
  withAudit,
  runAsUser,
  currentUserId,
  registerAuditHooks,
  addMissingAuditColumns,
  notRemoved,
};
