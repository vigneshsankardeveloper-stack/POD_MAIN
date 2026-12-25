-- Sidebar groups: Partners (Shipping Companies, Print Partners), Tracking (Wishlist, Cart) and
-- Store Config (Shipping Rules, a new page holding the shipping fee and free-shipping minimum from Settings).
-- Page routes stay the same, so access checks and audit entries are unchanged. Safe to run again.

-- 1. The three groups (no page of their own).
INSERT INTO menus (menuName, route, icon, parentId, sortOrder, isActive, isRemoved, createdAt, updatedAt)
SELECT n.menuName, n.route, n.icon, NULL, n.sortOrder, 1, 0, NOW(), NOW()
FROM (
  SELECT 'Partners' menuName, '/partners' route, 'building' icon, 7 sortOrder
  UNION ALL SELECT 'Tracking', '/tracking', 'eye', 8
  UNION ALL SELECT 'Store Config', '/store-config', 'lock', 9
) n
WHERE NOT EXISTS (SELECT 1 FROM (SELECT route, isRemoved FROM menus) x WHERE x.route = n.route COLLATE utf8mb4_unicode_ci AND x.isRemoved = 0);

-- 2. Move the existing pages into them.
UPDATE menus m JOIN (SELECT id FROM menus WHERE route = '/partners' AND isRemoved = 0) g
SET m.parentId = g.id, m.sortOrder = CASE m.route WHEN '/shipping-companies' THEN 1 ELSE 2 END, m.updatedAt = NOW()
WHERE m.route IN ('/shipping-companies', '/catalog/print-partners') AND m.isRemoved = 0;

UPDATE menus m JOIN (SELECT id FROM menus WHERE route = '/tracking' AND isRemoved = 0) g
SET m.parentId = g.id, m.sortOrder = CASE m.route WHEN '/wishlist-tracking' THEN 1 ELSE 2 END, m.updatedAt = NOW()
WHERE m.route IN ('/wishlist-tracking', '/cart-tracking') AND m.isRemoved = 0;

-- 3. The new Shipping Rules page.
INSERT INTO menus (menuName, route, icon, parentId, sortOrder, isActive, isRemoved, createdAt, updatedAt)
SELECT 'Shipping Rules', '/shipping-rules', 'truck', g.id, 1, 1, 0, NOW(), NOW()
FROM menus g
WHERE g.route = '/store-config' AND g.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT route, isRemoved FROM menus) x WHERE x.route = '/shipping-rules' AND x.isRemoved = 0);

-- 4. Access. Shipping Rules: whoever has Settings, with the same rights (it used to be a card there).
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT m.id, a.roleId, a.isReadable, a.isWritable, a.isDeletable, a.isActive, 0, NOW(), NOW()
FROM menus m
JOIN menus s ON s.route = '/settings' AND s.isRemoved = 0
JOIN (SELECT * FROM menu_roles_association) a ON a.menuId = s.id AND a.isRemoved = 0
WHERE m.route = '/shipping-rules' AND m.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT menuId, roleId, isRemoved FROM menu_roles_association) x WHERE x.menuId = m.id AND x.roleId = a.roleId AND x.isRemoved = 0);

-- Each group is readable by every role that can read one of its pages.
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT DISTINCT g.id, a.roleId, 1, 0, 0, 1, 0, NOW(), NOW()
FROM menus g
JOIN menus c ON c.parentId = g.id AND c.isRemoved = 0
JOIN (SELECT * FROM menu_roles_association) a ON a.menuId = c.id AND a.isRemoved = 0 AND a.isReadable = 1
WHERE g.route IN ('/partners', '/tracking', '/store-config') AND g.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT menuId, roleId, isRemoved FROM menu_roles_association) x WHERE x.menuId = g.id AND x.roleId = a.roleId AND x.isRemoved = 0);
