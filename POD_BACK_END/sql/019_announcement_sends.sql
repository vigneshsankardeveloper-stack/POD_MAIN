-- Announcements > Send: email and WhatsApp messages to customers, with a log per customer and channel.
-- Run BEFORE starting the back end that uses it (message_log gains two columns the app reads). Safe to run again.

CREATE TABLE IF NOT EXISTS announcement_sends (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  announcementId INT          NOT NULL,
  channels       JSON         NOT NULL,              -- ["email", "whatsapp"]
  emailSubject   VARCHAR(150) NULL,
  emailBody      TEXT         NULL,
  whatsappBody   TEXT         NULL,
  status         VARCHAR(10)  NOT NULL DEFAULT 'sending',  -- sending | done
  total          INT          NOT NULL DEFAULT 0,
  sent           INT          NOT NULL DEFAULT 0,
  failed         INT          NOT NULL DEFAULT 0,
  skipped        INT          NOT NULL DEFAULT 0,
  createdBy      INT          NULL,
  finishedAt     DATETIME     NULL,
  createdAt      DATETIME     NOT NULL,
  updatedAt      DATETIME     NOT NULL,
  INDEX announcement_sends_announcement_id (announcementId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- message_log: which send a message belongs to, and the address or number it went to.
SET @has = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'message_log' AND column_name = 'sendId');
SET @sql = IF(@has = 0, 'ALTER TABLE message_log ADD COLUMN sendId INT NULL AFTER providerMessageId, ADD COLUMN destination VARCHAR(160) NULL AFTER sendId, ADD INDEX message_log_send_id (sendId)', 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- WhatsApp stays off until the Twilio account is ready (Settings: messaging.whatsappEnabled). The app's default is
-- already off; nothing to insert.
