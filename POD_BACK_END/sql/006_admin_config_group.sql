-- "Admin Config" parent menu holding User, Role and Menu Management (SUPER_ADMIN only).
-- ADMIN keeps Home only. SUPER_ADMIN always has every menu (see routes/layout.ts).
INSERT INTO menus (menuName, route, icon, parentId, sortOrder, isActive, isRemoved, createdAt, updatedAt)
SELECT 'Admin Config', '/admin-config', 'lockCheck', NULL, 90, 1, 0, NOW(), NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM menus WHERE route = '/admin-config' AND isRemoved = 0);

UPDATE menus c JOIN (SELECT id FROM menus WHERE route = '/admin-config' AND isRemoved = 0) p
SET c.parentId = p.id, c.updatedAt = NOW()
WHERE c.route IN ('/user-management', '/role-management', '/menu-management') AND c.isRemoved = 0;

-- Child order inside the group.
UPDATE menus SET sortOrder = 1 WHERE route = '/user-management';
UPDATE menus SET sortOrder = 2 WHERE route = '/role-management';
UPDATE menus SET sortOrder = 3 WHERE route = '/menu-management';

-- SUPER_ADMIN row for the new parent (full rights).
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT m.id, r.id, 1, 1, 1, 1, 0, NOW(), NOW() FROM menus m JOIN roles r ON r.roleCode = 'SUPER_ADMIN'
WHERE m.route = '/admin-config' AND m.isRemoved = 0
  AND NOT EXISTS (SELECT 1 FROM menu_roles_association a WHERE a.menuId = m.id AND a.roleId = r.id AND a.isRemoved = 0);

-- Every role other than SUPER_ADMIN loses the group and its three pages.
UPDATE menu_roles_association a
JOIN roles r ON r.id = a.roleId
JOIN menus m ON m.id = a.menuId
SET a.isReadable = 0, a.isWritable = 0, a.isDeletable = 0, a.isActive = 0, a.updatedAt = NOW()
WHERE r.roleCode <> 'SUPER_ADMIN' AND a.isRemoved = 0
  AND m.route IN ('/admin-config', '/user-management', '/role-management', '/menu-management');

-- ADMIN: Home only (read; add/edit/delete kept as before on Home).
UPDATE menu_roles_association a JOIN roles r ON r.id = a.roleId JOIN menus m ON m.id = a.menuId
SET a.isReadable = 1, a.isActive = 1, a.updatedAt = NOW()
WHERE r.roleCode = 'ADMIN' AND m.route = '/home' AND a.isRemoved = 0;
