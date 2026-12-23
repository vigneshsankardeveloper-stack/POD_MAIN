-- Admin Config > API Keys: the menu and its access. The tables are in 018 (groups of NAME = value variables).
-- Safe to run again.

-- The menu, under Admin Config after Settings.
INSERT INTO menus (menuName, route, icon, parentId, sortOrder, isActive, isRemoved, createdAt, updatedAt)
SELECT 'API Keys', '/api-keys', 'lockCheck', g.id, 5, 1, 0, NOW(), NOW()
FROM menus g
WHERE g.route = '/admin-config' AND g.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT route, isRemoved FROM menus) x WHERE x.route = '/api-keys' AND x.isRemoved = 0);

-- Access: the same roles and rights as Settings (Store Owner and Super Admin).
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT m.id, a.roleId, a.isReadable, a.isWritable, a.isDeletable, a.isActive, 0, NOW(), NOW()
FROM menus m
JOIN menus s ON s.route = '/settings' AND s.isRemoved = 0
JOIN (SELECT * FROM menu_roles_association) a ON a.menuId = s.id AND a.isRemoved = 0
WHERE m.route = '/api-keys' AND m.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM (SELECT menuId, roleId, isRemoved FROM menu_roles_association) x WHERE x.menuId = m.id AND x.roleId = a.roleId AND x.isRemoved = 0);
