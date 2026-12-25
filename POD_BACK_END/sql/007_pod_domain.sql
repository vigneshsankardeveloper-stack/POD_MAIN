-- POD domain (docs v0.6, doc 10): replaces the early placeholder tables and links staff to print partners.
-- Safe to run more than once. Legacy tables are dropped only when they still have the placeholder columns
-- (they were empty when this was written); the new tables with the same names are left alone.

-- New tables made by an earlier sync may already point at the legacy tables; the new ones of the same name
-- satisfy those keys once sync recreates them.
SET @old_fk := @@FOREIGN_KEY_CHECKS;
SET FOREIGN_KEY_CHECKS = 0;

-- Placeholder `orders` (had orderNumber) and `customers` (had address) -> replaced by the doc 10 tables.
SET @drop_orders := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'orderNumber');
SET @sql := IF(@drop_orders > 0, 'DROP TABLE orders', 'SELECT 1'); PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
SET @drop_customers := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'customers' AND column_name = 'address');
SET @sql := IF(@drop_customers > 0, 'DROP TABLE customers', 'SELECT 1'); PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
DROP TABLE IF EXISTS orderItems;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
SET FOREIGN_KEY_CHECKS = @old_fk;

-- Fulfilment logins belong to a print partner (doc 10 §10.3 staff.partner_id).
SET @has_partner := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'partnerId');
SET @sql := IF(@has_partner = 0, 'ALTER TABLE users ADD COLUMN partnerId INT NULL AFTER roleId', 'SELECT 1'); PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- Restart the server afterwards: sequelize.sync() creates the POD tables. Then run `npm run seed:pod`.
