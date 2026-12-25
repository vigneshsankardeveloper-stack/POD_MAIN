-- Audit Log becomes its own sidebar group (Admin Activity, Store Activity), and Cart / Wishlist Tracking join Sales.
-- Run this BEFORE starting the back end that uses it: audit entries are written with the two new columns.

-- 1. Audit entries: the menu a change was made in, and the browser.
ALTER TABLE audit_logs
  ADD COLUMN menuRoute VARCHAR(150) NULL AFTER `after`,
  ADD COLUMN userAgent VARCHAR(300) NULL AFTER ip,
  ADD INDEX audit_logs_menu_route_at (menuRoute, `at`);

-- Earlier entries: the menu follows from the kind of record.
UPDATE audit_logs SET menuRoute = CASE entity
  WHEN 'Design' THEN '/catalog/designs'            WHEN 'Listing' THEN '/catalog/designs'
  WHEN 'ProductType' THEN '/catalog/products'      WHEN 'ProductStyle' THEN '/catalog/products'
  WHEN 'StyleColour' THEN '/catalog/products'      WHEN 'PrintSpec' THEN '/catalog/products'
  WHEN 'PrintArea' THEN '/catalog/products'        WHEN 'MockupTemplate' THEN '/catalog/templates'
  WHEN 'Sku' THEN IF(action IN ('set_stock', 'stock_csv'), '/catalog/stock', '/catalog/products')
  WHEN 'Collection' THEN '/catalog/collections'    WHEN 'Tag' THEN '/catalog/tags'
  WHEN 'PrintPartner' THEN '/catalog/print-partners'
  WHEN 'Order' THEN IF(action IN ('assign_shipping_company', 'create_shipment'), '/fulfilment', '/orders')
  WHEN 'PrintJob' THEN '/fulfilment'               WHEN 'Shipment' THEN '/fulfilment'
  WHEN 'ReturnRequest' THEN '/returns'             WHEN 'ReturnItem' THEN '/returns'
  WHEN 'Refund' THEN '/returns'                    WHEN 'Customer' THEN '/customers'
  WHEN 'Coupon' THEN '/coupons'                    WHEN 'ShippingCompany' THEN '/shipping-companies'
  WHEN 'Banner' THEN '/cms/banners'                WHEN 'Announcement' THEN '/cms/announcements'
  WHEN 'NavItem' THEN '/cms/navigation'            WHEN 'HomeSection' THEN '/cms/home-sections'
  WHEN 'Page' THEN '/cms/pages'                    WHEN 'Faq' THEN '/cms/faqs'
  WHEN 'Setting' THEN '/settings'
END
WHERE menuRoute IS NULL;

-- 2. Store tracking.
CREATE TABLE IF NOT EXISTS store_visitors (
  id         CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  ip         VARCHAR(45)  NULL,
  userAgent  VARCHAR(300) NULL,
  lastSeenAt DATETIME     NOT NULL,
  createdAt  DATETIME     NOT NULL,
  INDEX store_visitors_last_seen_at (lastSeenAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS store_events (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  visitorId CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  area      VARCHAR(10)  NOT NULL,
  action    VARCHAR(20)  NOT NULL,
  path      VARCHAR(300) NULL,
  listingId INT          NULL,
  skuId     INT          NULL,
  details   JSON         NULL,
  ip        VARCHAR(45)  NULL,
  userAgent VARCHAR(300) NULL,
  `at`      DATETIME     NOT NULL,
  INDEX store_events_area_at (area, `at`),
  INDEX store_events_visitor_id_at (visitorId, `at`),
  INDEX store_events_at (`at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cart_items (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  visitorId CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  listingId INT      NOT NULL,
  skuId     INT      NOT NULL,
  qty       INT      NOT NULL,
  createdAt DATETIME NOT NULL,
  updatedAt DATETIME NOT NULL,
  UNIQUE INDEX cart_items_visitor_id_sku_id_listing_id (visitorId, skuId, listingId),
  INDEX cart_items_listing_id (listingId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wishlist_items (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  visitorId CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  listingId INT      NOT NULL,
  createdAt DATETIME NOT NULL,
  UNIQUE INDEX wishlist_items_visitor_id_listing_id (visitorId, listingId),
  INDEX wishlist_items_listing_id (listingId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Menus: Audit Log leaves Admin Config and becomes a group; four new pages.
UPDATE menus SET parentId = NULL, sortOrder = 80, updatedAt = NOW() WHERE route = '/audit-log' AND isRemoved = 0;

INSERT INTO menus (menuName, route, icon, parentId, sortOrder, isActive, isRemoved, createdAt, updatedAt)
SELECT n.menuName, n.route, n.icon, p.id, n.sortOrder, 1, 0, NOW(), NOW()
FROM (
  SELECT 'Admin Activity' menuName, '/audit-log/admin' route, 'shieldCheck' icon, '/audit-log' parentRoute, 1 sortOrder
  UNION ALL SELECT 'Store Activity', '/audit-log/store', 'eye', '/audit-log', 2
  UNION ALL SELECT 'Cart Tracking', '/cart-tracking', 'cart', '/sales', 7
  UNION ALL SELECT 'Wishlist Tracking', '/wishlist-tracking', 'heart', '/sales', 8
) n
JOIN menus p ON p.route = n.parentRoute COLLATE utf8mb4_unicode_ci AND p.isRemoved = 0
WHERE NOT EXISTS (SELECT 1 FROM (SELECT route, isRemoved FROM menus) x WHERE x.route = n.route COLLATE utf8mb4_unicode_ci AND x.isRemoved = 0);

-- 4. Access. The two audit pages: every role that could open Audit Log. Tracking: Super Admin, Store Owner, Admin, and Operations (view).
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT m.id, a.roleId, a.isReadable, a.isWritable, a.isDeletable, a.isActive, 0, NOW(), NOW()
FROM menus m
JOIN menus g ON g.route = '/audit-log' AND g.isRemoved = 0
JOIN (SELECT * FROM menu_roles_association) a ON a.menuId = g.id AND a.isRemoved = 0
WHERE m.route IN ('/audit-log/admin', '/audit-log/store') AND m.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT menuId, roleId, isRemoved FROM menu_roles_association) x WHERE x.menuId = m.id AND x.roleId = a.roleId AND x.isRemoved = 0);

INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT m.id, r.id, 1, r.roleCode <> 'OPS', r.roleCode <> 'OPS', 1, 0, NOW(), NOW()
FROM menus m JOIN roles r ON r.roleCode IN ('SUPER_ADMIN', 'STORE_OWNER', 'ADMIN', 'OPS')
WHERE m.route IN ('/cart-tracking', '/wishlist-tracking') AND m.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT menuId, roleId, isRemoved FROM menu_roles_association) x WHERE x.menuId = m.id AND x.roleId = r.id AND x.isRemoved = 0);
