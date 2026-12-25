-- Sidebar order: Dashboard first, Admin Config last (both were on 2). 90 leaves room for new menus in between.
UPDATE menus SET sortOrder = 1, updatedAt = NOW() WHERE route = '/dashboard' AND isRemoved = 0;
UPDATE menus SET sortOrder = 90, updatedAt = NOW() WHERE route = '/admin-config' AND isRemoved = 0;
