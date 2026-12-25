-- One order = one shipping company = one shipment.
-- Run this BEFORE starting the back end that uses it: the app creates missing tables on startup, and the rename
-- below needs shipment_tracking_history not to exist yet.

-- 1. Shipping companies (Admin -> Sales -> Shipping Companies).
CREATE TABLE IF NOT EXISTS shipping_companies (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  name                VARCHAR(120) NOT NULL,
  contactPhone        VARCHAR(20)  NULL,
  contactEmail        VARCHAR(160) NULL,
  trackingUrlTemplate VARCHAR(500) NULL,   -- https://courier.example/track/{awb}
  isActive            TINYINT(1)   NOT NULL DEFAULT 1,
  isRemoved           TINYINT(1)   NOT NULL DEFAULT 0,
  createdBy           INT          NULL,
  updatedBy           INT          NULL,
  removedAt           DATETIME     NULL,
  removedBy           INT          NULL,
  createdAt           DATETIME     NOT NULL,
  updatedAt           DATETIME     NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Shipments: the company, what it charges us (paise) and the shipment date. `eta` is the expected delivery date.
--    An order can have one sale shipment only. Return pickups and exchange parcels are rows in this table too, so the
--    unique index covers sale shipments: for other rows its value is NULL, and NULLs never clash.
ALTER TABLE shipments
  MODIFY courier VARCHAR(120) NULL,
  ADD COLUMN shippingCompanyId INT NULL AFTER purpose,
  ADD COLUMN shippingCharge BIGINT NULL AFTER codAmount,
  ADD COLUMN shipmentDate DATE NULL AFTER shippingCharge,
  ADD CONSTRAINT shipments_shipping_company FOREIGN KEY (shippingCompanyId) REFERENCES shipping_companies (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD UNIQUE INDEX shipments_one_sale_per_order ((CASE WHEN purpose = 'sale' THEN orderId END));

-- 3. Tracking history: the existing table under its new name, with a note per entry.
RENAME TABLE tracking_events TO shipment_tracking_history;
ALTER TABLE shipment_tracking_history
  RENAME INDEX tracking_events_shipment_id TO shipment_tracking_history_shipment_id,
  ADD COLUMN note VARCHAR(300) NULL AFTER location;

-- 4. Menu under Sales, with the same access as npm run seed:pod gives.
INSERT INTO menus (menuName, route, icon, parentId, sortOrder, isActive, isRemoved, createdAt, updatedAt)
SELECT 'Shipping Companies', '/shipping-companies', 'truck', p.id, 6, 1, 0, NOW(), NOW()
FROM menus p
WHERE p.route = '/sales' AND p.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT route, isRemoved FROM menus) x WHERE x.route = '/shipping-companies' AND x.isRemoved = 0);

INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT m.id, r.id, 1, 1, r.roleCode <> 'OPS', 1, 0, NOW(), NOW()
FROM menus m JOIN roles r ON r.roleCode IN ('SUPER_ADMIN', 'STORE_OWNER', 'ADMIN', 'OPS')
WHERE m.route = '/shipping-companies' AND m.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT menuId, roleId, isRemoved FROM menu_roles_association) x WHERE x.menuId = m.id AND x.roleId = r.id AND x.isRemoved = 0);
