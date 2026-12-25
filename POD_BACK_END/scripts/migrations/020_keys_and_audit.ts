// Migration 020: primary keys named after their table, foreign keys named after the key they point at,
// and the same audit columns on every table.
//
//   1. Every primary key `id` becomes <table>Id (orders.id -> orders.orderId, product_styles.id -> productStyleId).
//   2. Foreign key columns take the name of the key they point at (skus.styleId -> skus.productStyleId).
//      A column that says what role the row plays keeps that word in front (listings.defaultStyleId ->
//      defaultProductStyleId, menus.parentId -> parentMenuId).
//   3. Tables keyed on two columns (design_tags, settings, ...) get an AUTO_INCREMENT <table>Id primary key;
//      the old key stays as a UNIQUE index so no duplicate rows can appear.
//   4. Every table has isActive, isRemoved, createdAt, createdBy, updatedAt, updatedBy (and removedAt, removedBy).
//      Those six columns allow NULL and default to NULL; the app fills them in (utils/audit.ts).
//      Rows that existed before get isActive = 1, isRemoved = 0, and createdAt/updatedAt from the row's own
//      time column (`at`, `issuedAt`, ...) where it has one.
//
// Existing data is kept: columns are renamed in place (MySQL 8 updates the foreign keys that use them).
// Safe to run again: each step checks the live schema first.
//
//   npx tsx scripts/migrations/020_keys_and_audit.ts                 # DATABASE_NAME from .env
//   npx tsx scripts/migrations/020_keys_and_audit.ts POD_TEST        # another database
//   npx tsx scripts/migrations/020_keys_and_audit.ts POD --dry-run   # print the SQL only
//
// Back up first (mysqldump). DDL in MySQL cannot be rolled back.
import "dotenv/config";
import mysql from "mysql2/promise";

/** table -> its primary key after this migration. */
export const PRIMARY_KEYS: Record<string, string> = {
  addresses: "addressId",
  announcement_sends: "announcementSendId",
  announcements: "announcementId",
  api_key_groups: "apiKeyGroupId",
  api_key_variables: "apiKeyVariableId",
  audit_logs: "auditLogId",
  banners: "bannerId",
  cart_items: "cartItemId",
  cod_decisions: "codDecisionId",
  collection_items: "collectionItemId",
  collections: "collectionId",
  coupon_redemptions: "couponRedemptionId",
  coupons: "couponId",
  credit_note_lines: "creditNoteLineId",
  credit_notes: "creditNoteId",
  customers: "customerId",
  design_assets: "designAssetId",
  design_events: "designEventId",
  design_tags: "designTagId",
  designs: "designId",
  document_sequences: "documentSequenceId",
  faqs: "faqId",
  home_sections: "homeSectionId",
  invoice_lines: "invoiceLineId",
  invoices: "invoiceId",
  listing_colours: "listingColourId",
  listing_daily_stats: "listingDailyStatId",
  listing_prices: "listingPriceId",
  listings: "listingId",
  menu_roles_association: "menuRoleAssociationId",
  menus: "menuId",
  message_log: "messageLogId",
  mockup_templates: "mockupTemplateId",
  nav_items: "navItemId",
  notifications: "notificationId",
  order_item_events: "orderItemEventId",
  order_items: "orderItemId",
  order_notes: "orderNoteId",
  orders: "orderId",
  pages: "pageId",
  payments: "paymentId",
  placements: "placementId",
  print_areas: "printAreaId",
  print_jobs: "printJobId",
  print_partners: "printPartnerId",
  print_specs: "printSpecId",
  product_styles: "productStyleId",
  product_types: "productTypeId",
  refund_items: "refundItemId",
  refunds: "refundId",
  renders: "renderId",
  return_items: "returnItemId",
  return_requests: "returnRequestId",
  roles: "roleId",
  rto_stats: "rtoStatId",
  search_queries: "searchQueryId",
  settings: "settingId",
  shipment_items: "shipmentItemId",
  shipment_tracking_history: "shipmentTrackingHistoryId",
  shipments: "shipmentId",
  shipping_companies: "shippingCompanyId",
  shipping_rules: "shippingRuleId",
  skus: "skuId",
  stock_events: "stockEventId",
  store_events: "storeEventId",
  store_visitors: "storeVisitorId", // stays a UUID (the browser makes it), not AUTO_INCREMENT
  style_colours: "styleColourId",
  switchedUserLogs: "switchedUserLogId",
  tags: "tagId",
  users: "userId",
  userSessions: "userSessionId",
  wishlist_items: "wishlistItemId",
};

/** Foreign key columns renamed to match the key they point at: table -> { old: new }. */
export const FOREIGN_KEY_RENAMES: Record<string, Record<string, string>> = {
  style_colours: { styleId: "productStyleId" },
  skus: { styleId: "productStyleId", colourId: "styleColourId" },
  print_specs: { styleId: "productStyleId" },
  print_areas: { styleId: "productStyleId" },
  mockup_templates: { styleId: "productStyleId", colourId: "styleColourId" },
  listing_prices: { styleId: "productStyleId" },
  listing_colours: { colourId: "styleColourId" },
  placements: { styleId: "productStyleId" },
  renders: { styleId: "productStyleId", colourId: "styleColourId" },
  listings: { defaultStyleId: "defaultProductStyleId", defaultColourId: "defaultStyleColourId", styleIds: "productStyleIds" },
  print_jobs: { partnerId: "printPartnerId", reprintOfJobId: "reprintOfPrintJobId" },
  users: { partnerId: "printPartnerId" },
  api_key_variables: { groupId: "apiKeyGroupId" },
  design_events: { staffId: "userId" },
  order_notes: { staffId: "userId" },
  audit_logs: { staffId: "userId" },
  message_log: { sendId: "announcementSendId" },
  store_events: { visitorId: "storeVisitorId" },
  cart_items: { visitorId: "storeVisitorId" },
  wishlist_items: { visitorId: "storeVisitorId" },
  order_items: { exchangeOfItemId: "exchangeOfOrderItemId" },
  designs: { originalAssetId: "originalDesignAssetId" },
  tags: { synonymOf: "synonymOfTagId" },
  menus: { parentId: "parentMenuId" },
  nav_items: { parentId: "parentNavItemId" },
};

/** A table's own time column, used to fill createdAt for rows that had none. */
const TIME_COLUMNS = ["at", "issuedAt", "occurredAt", "queuedAt", "placedAt", "lastSeenAt"];

const AUDIT_COLUMNS: Record<string, string> = {
  isActive: "TINYINT(1) NULL DEFAULT NULL",
  isRemoved: "TINYINT(1) NULL DEFAULT NULL",
  createdAt: "DATETIME NULL DEFAULT NULL",
  createdBy: "INT NULL DEFAULT NULL",
  updatedAt: "DATETIME NULL DEFAULT NULL",
  updatedBy: "INT NULL DEFAULT NULL",
};
// Kept for soft delete (who removed a row, and when); added where missing, already NULL-able.
const REMOVAL_COLUMNS: Record<string, string> = {
  removedAt: "DATETIME NULL DEFAULT NULL",
  removedBy: "INT NULL DEFAULT NULL",
};

type Column = { name: string; key: string; extra: string; type: string; nullable: boolean; default: string | null };

const main = async () => {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const database = args.find((a) => !a.startsWith("--")) || process.env.DATABASE_NAME;
  if (!database || !/^[A-Za-z0-9_]+$/.test(database)) throw new Error(`Invalid database name: ${database}`);

  const connection = await mysql.createConnection({
    host: process.env.HOST_NAME,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER_NAME,
    password: process.env.DB_PASSWORD,
    database,
    allowPublicKeyRetrieval: ["127.0.0.1", "localhost", "::1"].includes(process.env.HOST_NAME || ""),
  });

  const run = async (sql: string) => {
    console.log(`${sql};`);
    if (!dryRun) await connection.query(sql);
  };
  const columnsOf = async (table: string): Promise<Column[]> => {
    const [rows] = await connection.query<any[]>(
      `SELECT column_name name, column_key \`key\`, extra, column_type type, is_nullable = 'YES' nullable, column_default \`default\`
       FROM information_schema.columns WHERE table_schema = ? AND table_name = ? ORDER BY ordinal_position`,
      [database, table]
    );
    return rows.map((r) => ({ ...r, nullable: Boolean(r.nullable) }));
  };
  const primaryKeyOf = async (table: string): Promise<string[]> => {
    const [rows] = await connection.query<any[]>(
      `SELECT column_name name FROM information_schema.key_column_usage
       WHERE table_schema = ? AND table_name = ? AND constraint_name = 'PRIMARY' ORDER BY ordinal_position`,
      [database, table]
    );
    return rows.map((r) => r.name);
  };
  const indexExists = async (table: string, name: string) => {
    const [rows] = await connection.query<any[]>(
      `SELECT 1 FROM information_schema.statistics WHERE table_schema = ? AND table_name = ? AND index_name = ? LIMIT 1`,
      [database, table, name]
    );
    return rows.length > 0;
  };

  // index name -> its columns in order (primary key left out).
  const indexesOf = async (table: string): Promise<Record<string, string[]>> => {
    const [rows] = await connection.query<any[]>(
      `SELECT index_name name, column_name col FROM information_schema.statistics
       WHERE table_schema = ? AND table_name = ? AND index_name <> 'PRIMARY' AND column_name IS NOT NULL ORDER BY index_name, seq_in_index`,
      [database, table]
    );
    const indexes: Record<string, string[]> = {};
    rows.forEach((r) => (indexes[r.name] ||= []).push(r.col));
    return indexes;
  };
  // Sequelize's name for an unnamed index: table plus each column in snake_case.
  const autoIndexName = (table: string, cols: string[]) => [table, ...cols.map((c) => c.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase())].join("_");

  const [tableRows] = await connection.query<any[]>(
    `SELECT table_name name FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'`,
    [database]
  );
  const tables: string[] = tableRows.map((r) => r.name);
  const unknown = tables.filter((t) => !PRIMARY_KEYS[t]);
  if (unknown.length) console.log(`-- Not in this migration (left alone): ${unknown.join(", ")}`);

  console.log(`-- Migration 020 on ${database}${dryRun ? " (dry run)" : ""}`);
  await run("SET FOREIGN_KEY_CHECKS = 0");
  try {
    for (const table of tables.filter((t) => PRIMARY_KEYS[t]).sort()) {
      const pk = PRIMARY_KEYS[table];
      let columns = await columnsOf(table);
      const has = (name: string) => columns.some((c) => c.name === name);
      console.log(`\n-- ${table}`);

      // 1 + 2: renames. The old primary key `id` becomes <table>Id; foreign keys take their target's key name.
      const renames: [string, string][] = [];
      if (has("id") && !has(pk)) renames.push(["id", pk]);
      for (const [from, to] of Object.entries(FOREIGN_KEY_RENAMES[table] || {})) {
        if (has(from) && !has(to)) renames.push([from, to]);
      }
      if (renames.length) {
        await run(`ALTER TABLE \`${table}\` ${renames.map(([from, to]) => `RENAME COLUMN \`${from}\` TO \`${to}\``).join(", ")}`);
        columns = await columnsOf(table);
      }

      // Indexes named after the old columns (Sequelize's default name: table_col_col) take the new names,
      // so the app's startup sync finds them instead of adding a second copy.
      const oldName: Record<string, string> = { [pk]: "id", ...Object.fromEntries(Object.entries(FOREIGN_KEY_RENAMES[table] || {}).map(([from, to]) => [to, from])) };
      for (const [index, indexColumns] of Object.entries(await indexesOf(table))) {
        const fromName = autoIndexName(table, indexColumns.map((c) => oldName[c] || c));
        const toName = autoIndexName(table, indexColumns);
        if (index === fromName && fromName !== toName && !(await indexExists(table, toName))) {
          await run(`ALTER TABLE \`${table}\` RENAME INDEX \`${fromName}\` TO \`${toName}\``);
        }
      }

      // 3: tables keyed on other columns get an AUTO_INCREMENT key; the old key becomes UNIQUE.
      const currentKey = await primaryKeyOf(table);
      if (!(currentKey.length === 1 && currentKey[0] === pk)) {
        if (currentKey.length) {
          const uniqueName = `${table}_unique`;
          if (!(await indexExists(table, uniqueName))) {
            await run(`ALTER TABLE \`${table}\` ADD UNIQUE KEY \`${uniqueName}\` (${currentKey.map((c) => `\`${c}\``).join(", ")})`);
          }
          await run(`ALTER TABLE \`${table}\` DROP PRIMARY KEY, ADD COLUMN \`${pk}\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST`);
        } else {
          await run(`ALTER TABLE \`${table}\` ADD COLUMN \`${pk}\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST`);
        }
        columns = await columnsOf(table);
      }

      // 4: audit columns. Add what is missing, then make the six NULL-able with no default.
      const changes: string[] = [];
      for (const [name, definition] of Object.entries({ ...AUDIT_COLUMNS, ...REMOVAL_COLUMNS })) {
        const column = columns.find((c) => c.name === name);
        if (!column) changes.push(`ADD COLUMN \`${name}\` ${definition}`);
        else if (AUDIT_COLUMNS[name] && (!column.nullable || column.default !== null)) changes.push(`MODIFY COLUMN \`${name}\` ${definition}`);
      }
      if (changes.length) await run(`ALTER TABLE \`${table}\` ${changes.join(", ")}`);

      // Old rows: fill the flags and times they never had.
      const timeColumn = TIME_COLUMNS.find((name) => columns.some((c) => c.name === name));
      const createdFrom = ["`createdAt`", timeColumn && `\`${timeColumn}\``, "`updatedAt`", "UTC_TIMESTAMP()"].filter(Boolean).join(", ");
      await run(
        `UPDATE \`${table}\` SET ` +
          "`isActive` = COALESCE(`isActive`, 1), `isRemoved` = COALESCE(`isRemoved`, 0), " +
          `\`createdAt\` = COALESCE(${createdFrom}), \`updatedAt\` = COALESCE(\`updatedAt\`, \`createdAt\`) ` +
          "WHERE `isActive` IS NULL OR `isRemoved` IS NULL OR `createdAt` IS NULL OR `updatedAt` IS NULL"
      );
    }
  } finally {
    await run("SET FOREIGN_KEY_CHECKS = 1");
    await connection.end();
  }
  console.log(`\n-- Done: ${database}`);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
