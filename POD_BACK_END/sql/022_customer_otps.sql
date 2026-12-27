-- One-time codes for shoppers signing in on the store (routes/store-customer.ts).
-- The server also creates this table on start when it is missing.
CREATE TABLE IF NOT EXISTS customer_otps (
  customerOtpId INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  phone VARCHAR(20) NOT NULL,
  codeHash VARCHAR(64) NOT NULL,
  ip VARCHAR(45) NULL,
  attempts INT NOT NULL DEFAULT 0,
  expiresAt DATETIME NOT NULL,
  usedAt DATETIME NULL,
  isActive TINYINT(1) NOT NULL DEFAULT 1,
  isRemoved TINYINT(1) NOT NULL DEFAULT 0,
  createdBy INT NULL,
  updatedBy INT NULL,
  removedAt DATETIME NULL,
  removedBy INT NULL,
  createdAt DATETIME NOT NULL,
  updatedAt DATETIME NOT NULL,
  KEY customer_otps_phone_created_at (phone, createdAt),
  KEY customer_otps_ip_created_at (ip, createdAt)
);
