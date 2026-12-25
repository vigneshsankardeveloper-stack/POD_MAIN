-- Reports becomes a group: Orders, Invoice, Sales and GST reports get a page each; the other reports
-- (margin, coupons, returns, RTO, searches, designs) stay together on More Reports. Safe to run again.

-- 1. The pages, under the existing /reports row (which keeps its id and grants, and now has no page of its own).
INSERT INTO menus (menuName, route, icon, parentId, sortOrder, isActive, isRemoved, createdAt, updatedAt)
SELECT n.menuName, n.route, n.icon, g.id, n.sortOrder, 1, 0, NOW(), NOW()
FROM (
  SELECT 'Orders Report' menuName, '/reports/orders' route, 'cart' icon, 1 sortOrder
  UNION ALL SELECT 'Invoice Report', '/reports/invoices', 'list', 2
  UNION ALL SELECT 'Sales Report', '/reports/sales', 'chart', 3
  UNION ALL SELECT 'GST Report', '/reports/gst', 'idCard', 4
  UNION ALL SELECT 'More Reports', '/reports/more', 'filter', 5
) n
JOIN menus g ON g.route = '/reports' AND g.isRemoved = 0
WHERE NOT EXISTS (SELECT 1 FROM (SELECT route, isRemoved FROM menus) x WHERE x.route = n.route COLLATE utf8mb4_unicode_ci AND x.isRemoved = 0);

-- 2. Access: every role that had Reports gets each report page with the same rights.
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT m.id, a.roleId, a.isReadable, a.isWritable, a.isDeletable, a.isActive, 0, NOW(), NOW()
FROM menus m
JOIN menus g ON g.route = '/reports' AND g.isRemoved = 0
JOIN (SELECT * FROM menu_roles_association) a ON a.menuId = g.id AND a.isRemoved = 0
WHERE m.parentId = g.id AND m.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT menuId, roleId, isRemoved FROM menu_roles_association) x WHERE x.menuId = m.id AND x.roleId = a.roleId AND x.isRemoved = 0);
