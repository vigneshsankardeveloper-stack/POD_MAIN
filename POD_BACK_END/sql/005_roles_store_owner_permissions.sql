-- STORE_OWNER role; ADMIN gets full access to every menu; STORE_OWNER starts with Home (read only).
INSERT INTO roles (roleCode, roleName, isActive, isRemoved, createdAt, updatedAt)
SELECT 'STORE_OWNER', 'Store Owner', 1, 0, NOW(), NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE roleCode = 'STORE_OWNER');

-- ADMIN: read, add/edit and delete on every menu.
UPDATE menu_roles_association a JOIN roles r ON r.id = a.roleId
SET a.isReadable = 1, a.isWritable = 1, a.isDeletable = 1, a.isActive = 1, a.updatedAt = NOW()
WHERE r.roleCode = 'ADMIN' AND a.isRemoved = 0;
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT m.id, r.id, 1, 1, 1, 1, 0, NOW(), NOW() FROM menus m JOIN roles r ON r.roleCode = 'ADMIN'
WHERE m.isRemoved = 0 AND NOT EXISTS (SELECT 1 FROM menu_roles_association a WHERE a.menuId = m.id AND a.roleId = r.id AND a.isRemoved = 0);

-- STORE_OWNER: Home, read only.
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable, isActive, isRemoved, createdAt, updatedAt)
SELECT m.id, r.id, 1, 0, 0, 1, 0, NOW(), NOW() FROM menus m JOIN roles r ON r.roleCode = 'STORE_OWNER'
WHERE m.route = '/home' AND NOT EXISTS (SELECT 1 FROM menu_roles_association a WHERE a.menuId = m.id AND a.roleId = r.id AND a.isRemoved = 0);
