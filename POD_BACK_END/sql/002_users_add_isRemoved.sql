-- Soft delete for users: removed users stay in the table but cannot log in
-- and are hidden from the admin panel.
ALTER TABLE users ADD COLUMN isRemoved TINYINT(1) DEFAULT 0 AFTER isVerified;
