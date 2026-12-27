-- The admin's Home page is gone: it only held a welcome line. Login now opens the first page each role can use
-- (the Dashboard for most). The menu is marked removed, not deleted. Safe to run again.
UPDATE menus SET isRemoved = 1, isActive = 0, updatedAt = NOW() WHERE route = '/home' AND isRemoved = 0;
