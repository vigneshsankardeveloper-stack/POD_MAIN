// Audit columns every table has, and the hooks that fill them in.
//
//   isActive, isRemoved                  flags (removing = soft delete, the row stays)
//   createdAt, updatedAt                 set by Sequelize (timestamps)
//   createdBy, updatedBy                 userId of the logged-in user who made the change
//   removedAt, removedBy                 set when isRemoved changes to true
//
// In MySQL the first six allow NULL and default to NULL (sql migration 020). The app fills them in
// on every write: isActive = true and isRemoved = false unless given (hooks below).
//
// The logged-in user comes from authenticateToken(), which runs the rest of the
// request inside runAsUser(). Writes made outside a request (seed script, login
// before the user is known) leave the *By columns NULL.
import { AsyncLocalStorage } from "async_hooks";
import { DataTypes, type ModelAttributes, type ModelStatic, type Sequelize } from "sequelize";

const AUDIT_COLUMN_NAMES = ["isActive", "isRemoved", "createdBy", "updatedBy", "removedAt", "removedBy"];

const requestContext = new AsyncLocalStorage<{ userId: number | null }>();

const runAsUser = <T>(userId: number | null | undefined, callback: () => T): T => requestContext.run({ userId: userId || null }, callback);
const currentUserId = (): number | null => requestContext.getStore()?.userId || null;

// Spread into every model's attributes: sequelize.define("X", withAudit({ ... }))
const withAudit = (attributes: ModelAttributes): ModelAttributes => ({
  ...attributes,
  isActive: { type: DataTypes.BOOLEAN, allowNull: true },
  isRemoved: { type: DataTypes.BOOLEAN, allowNull: true },
  createdAt: { type: DataTypes.DATE, allowNull: true },
  createdBy: { type: DataTypes.INTEGER, allowNull: true },
  updatedAt: { type: DataTypes.DATE, allowNull: true },
  updatedBy: { type: DataTypes.INTEGER, allowNull: true },
  removedAt: { type: DataTypes.DATE, allowNull: true },
  removedBy: { type: DataTypes.INTEGER, allowNull: true },
});

const hasAudit = (model: any): boolean => Boolean(model.rawAttributes.isRemoved && model.rawAttributes.updatedBy);

// New rows are active and not removed unless the caller says otherwise (the columns themselves default to NULL).
const stampNew = (instance: any, userId: number | null) => {
  if (instance.isActive == null) instance.isActive = true;
  if (instance.isRemoved == null) instance.isRemoved = false;
  if (instance.createdBy == null) instance.createdBy = userId;
  if (instance.updatedBy == null) instance.updatedBy = userId;
};

// Keeps removedAt/removedBy in step with isRemoved on a single row.
const stampRemoval = (instance: any, userId: number | null) => {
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
const hooked = new WeakSet<Sequelize>();
const registerAuditHooks = (sequelize: Sequelize) => {
  if (hooked.has(sequelize)) return;
  hooked.add(sequelize);

  sequelize.addHook("beforeCreate", (instance: any) => {
    if (!hasAudit(instance.constructor)) return;
    stampNew(instance, currentUserId());
  });

  sequelize.addHook("beforeBulkCreate", (instances: any[], options: any) => {
    if (!instances.length || !hasAudit(instances[0].constructor)) return;
    const userId = currentUserId();
    instances.forEach((instance) => stampNew(instance, userId));
    if (options.fields) options.fields.push("isActive", "isRemoved", "createdBy", "updatedBy");
  });

  // instance.update() / instance.save(): Sequelize also saves fields changed here.
  // { silent: true } (login code bookkeeping) leaves updatedAt/updatedBy alone.
  sequelize.addHook("beforeUpdate", (instance: any, options: any) => {
    if (!hasAudit(instance.constructor) || options.silent) return;
    const userId = currentUserId();
    instance.updatedBy = userId;
    stampRemoval(instance, userId);
  });

  // Model.update({ ... }, { where }): no instances, so edit the values being written.
  sequelize.addHook("beforeBulkUpdate", (options: any) => {
    if (!hasAudit(options.model)) return;
    const userId = currentUserId();
    const extra: Record<string, unknown> = { updatedBy: userId };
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
// This adds any missing audit column to existing tables: NULL-able, default NULL, like migration 020.
const addMissingAuditColumns = async (sequelize: Sequelize) => {
  const queryInterface = sequelize.getQueryInterface();
  const added: string[] = [];
  for (const model of Object.values(sequelize.models) as ModelStatic<any>[]) {
    if (!hasAudit(model)) continue;
    const table = model.getTableName();
    const existing = await queryInterface.describeTable(table);
    for (const column of [...AUDIT_COLUMN_NAMES, "createdAt", "updatedAt"]) {
      if (existing[column] || !model.rawAttributes[column]) continue;
      await queryInterface.addColumn(table, column, { type: model.rawAttributes[column].type, allowNull: true, defaultValue: null });
      added.push(`${table}.${column}`);
    }
  }
  if (added.length) console.log(`  Added audit columns: ${added.join(", ")}`);
  return added;
};

// Rows that are not removed: spread into a where clause.
const notRemoved = { isRemoved: false };

export {
  AUDIT_COLUMN_NAMES,
  withAudit,
  runAsUser,
  currentUserId,
  registerAuditHooks,
  addMissingAuditColumns,
  notRemoved,
};
