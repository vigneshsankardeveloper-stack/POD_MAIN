-- Shipping rules (Store Config > Shipping Rules): several fees by order value instead of one flat fee with a
-- free-shipping minimum. Each rule covers order values from minOrder (included) to below maxOrder (NULL: and above),
-- in paise, after discounts. An order no active rule covers pays shipping.flatFee (the default fee on the same page).
-- Safe to run again, before or after the back end has created the table.

CREATE TABLE IF NOT EXISTS shipping_rules (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(80) NOT NULL,
  minOrder   BIGINT      NOT NULL DEFAULT 0,
  maxOrder   BIGINT      NULL,
  fee        BIGINT      NOT NULL DEFAULT 0,
  isActive   TINYINT(1)  NOT NULL DEFAULT 1,
  isRemoved  TINYINT(1)  NOT NULL DEFAULT 0,
  createdBy  INT         NULL,
  updatedBy  INT         NULL,
  removedAt  DATETIME    NULL,
  removedBy  INT         NULL,
  createdAt  DATETIME    NOT NULL,
  updatedAt  DATETIME    NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The rule the store had, as rules (only into an empty table). Missing settings take the old defaults:
-- free shipping on, from ₹499, else ₹59.
SET @enabled   = COALESCE((SELECT JSON_UNQUOTE(value) FROM settings WHERE `key` = 'shipping.freeEnabled'), 'true') IN ('true', '1');
SET @threshold = COALESCE((SELECT CAST(JSON_UNQUOTE(value) AS UNSIGNED) FROM settings WHERE `key` = 'shipping.freeThreshold'), 49900);
SET @fee       = COALESCE((SELECT CAST(JSON_UNQUOTE(value) AS UNSIGNED) FROM settings WHERE `key` = 'shipping.flatFee'), 5900);

INSERT INTO shipping_rules (name, minOrder, maxOrder, fee, isActive, isRemoved, createdAt, updatedAt)
SELECT n.name, n.minOrder, n.maxOrder, n.fee, 1, 0, NOW(), NOW()
FROM (
  SELECT 'Standard shipping' name, 0 minOrder, IF(@enabled, @threshold, NULL) maxOrder, @fee fee, 1 keep FROM DUAL WHERE NOT (@enabled AND @threshold = 0)
  UNION ALL SELECT 'Free shipping', @threshold, NULL, 0, 1 FROM DUAL WHERE @enabled
) n
WHERE NOT EXISTS (SELECT 1 FROM (SELECT id FROM shipping_rules) x);

-- shipping.freeEnabled and shipping.freeThreshold are no longer used; their rows are left in place (hidden in Settings).
