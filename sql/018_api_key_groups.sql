-- API Keys as groups of variables: the store owner creates a group (AWS, Shiprocket ...) and adds variables to it,
-- NAME = value. A variable takes over from the same name in .env. Values are encrypted with ENCRYPTION_SECRET.
-- Safe to run again.

CREATE TABLE IF NOT EXISTS api_key_groups (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(80)  NOT NULL,
  description VARCHAR(300) NULL,
  isActive    TINYINT(1)   NOT NULL DEFAULT 1,
  isRemoved   TINYINT(1)   NOT NULL DEFAULT 0,
  createdBy   INT          NULL,
  updatedBy   INT          NULL,
  removedAt   DATETIME     NULL,
  removedBy   INT          NULL,
  createdAt   DATETIME     NOT NULL,
  updatedAt   DATETIME     NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS api_key_variables (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  groupId     INT          NOT NULL,
  name        VARCHAR(80)  NOT NULL,              -- e.g. SHIPROCKET_API_KEY; unique among variables not removed (checked on save)
  valueEnc    TEXT         NOT NULL,              -- iv:ciphertext (aes-256-cbc)
  isSecret    TINYINT(1)   NOT NULL DEFAULT 1,    -- secret values are never shown again, only their last 4 characters
  isActive    TINYINT(1)   NOT NULL DEFAULT 1,
  isRemoved   TINYINT(1)   NOT NULL DEFAULT 0,
  createdBy   INT          NULL,
  updatedBy   INT          NULL,
  removedAt   DATETIME     NULL,
  removedBy   INT          NULL,
  createdAt   DATETIME     NOT NULL,
  updatedAt   DATETIME     NOT NULL,
  INDEX api_key_variables_group_id (groupId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The earlier shapes (api_credentials from 017, api_services from an unfinished version) are dropped, only when empty.
SET @rows = IF((SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'api_credentials') = 0, -1,
  (SELECT table_rows FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'api_credentials'));
SET @sql = IF(@rows = -1, 'DO 0', 'SELECT COUNT(*) INTO @rows FROM api_credentials');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
SET @sql = IF(@rows = 0, 'DROP TABLE api_credentials', 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @rows = IF((SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'api_services') = 0, -1, 1);
SET @sql = IF(@rows = -1, 'DO 0', 'SELECT COUNT(*) INTO @rows FROM api_services');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
SET @sql = IF(@rows = 0, 'DROP TABLE api_services', 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
