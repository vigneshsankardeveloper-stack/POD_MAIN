-- Admin panel auth tables: roles, menus, menu_roles_association, users.
-- The app also creates these on startup (utils/syncModels.ts); this file is
-- for setting up a database by hand. Columns match the models in models/.

CREATE TABLE IF NOT EXISTS roles (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  roleCode    VARCHAR(50)  NOT NULL UNIQUE,
  roleName    VARCHAR(100) NOT NULL,
  -- audit columns (every table has these; see utils/audit.ts)
  isActive    TINYINT(1)   NOT NULL DEFAULT 1,
  isRemoved   TINYINT(1)   NOT NULL DEFAULT 0,
  createdAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  createdBy   INT,
  updatedAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updatedBy   INT,
  removedAt   DATETIME,
  removedBy   INT
);

CREATE TABLE IF NOT EXISTS menus (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  menuName    VARCHAR(100) NOT NULL,
  route       VARCHAR(200) NOT NULL,
  icon        VARCHAR(100),
  parentId    INT,                      -- NULL = top-level menu
  sortOrder   INT          DEFAULT 0,
  -- audit columns (every table has these; see utils/audit.ts)
  isActive    TINYINT(1)   NOT NULL DEFAULT 1,
  isRemoved   TINYINT(1)   NOT NULL DEFAULT 0,
  createdAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  createdBy   INT,
  updatedAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updatedBy   INT,
  removedAt   DATETIME,
  removedBy   INT,
  CONSTRAINT fk_menus_parent FOREIGN KEY (parentId) REFERENCES menus(id)
);

-- Which role sees which menu, and what it may do there.
CREATE TABLE IF NOT EXISTS menu_roles_association (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  menuId      INT        NOT NULL,
  roleId      INT        NOT NULL,
  isReadable  TINYINT(1) DEFAULT 1,
  isWritable  TINYINT(1) DEFAULT 0,
  isDeletable TINYINT(1) DEFAULT 0,
  -- audit columns (every table has these; see utils/audit.ts)
  isActive    TINYINT(1)   NOT NULL DEFAULT 1,
  isRemoved   TINYINT(1)   NOT NULL DEFAULT 0,
  createdAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  createdBy   INT,
  updatedAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updatedBy   INT,
  removedAt   DATETIME,
  removedBy   INT,
  UNIQUE KEY uq_menu_role (menuId, roleId),
  CONSTRAINT fk_mra_menu FOREIGN KEY (menuId) REFERENCES menus(id),
  CONSTRAINT fk_mra_role FOREIGN KEY (roleId) REFERENCES roles(id)
);

CREATE TABLE IF NOT EXISTS users (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  userName          VARCHAR(100) NOT NULL UNIQUE,
  department        VARCHAR(100),
  name              VARCHAR(150) NOT NULL,
  email             VARCHAR(150),
  phone             VARCHAR(20),
  dateOfBirth       DATE,
  password          VARCHAR(64)  NOT NULL,   -- SHA-256 hex (utils/hashings.ts)
  roleId            INT          NOT NULL,
  verificationCode  VARCHAR(20),             -- login OTP, cleared after use
  expirationTime    DATETIME,                -- OTP expiry (5 minutes after sending)
  isVerified        TINYINT(1)   DEFAULT 0,
  -- audit columns (every table has these; see utils/audit.ts)
  isActive    TINYINT(1)   NOT NULL DEFAULT 1,
  isRemoved   TINYINT(1)   NOT NULL DEFAULT 0,
  createdAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  createdBy   INT,
  updatedAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updatedBy   INT,
  removedAt   DATETIME,
  removedBy   INT,
  CONSTRAINT fk_users_role FOREIGN KEY (roleId) REFERENCES roles(id)
);

-- ---------------------------------------------------------------------------
-- Sample data
-- ---------------------------------------------------------------------------

INSERT INTO roles (id, roleCode, roleName) VALUES
  (1, 'SUPER_ADMIN', 'Super Admin'),
  (2, 'ADMIN',       'Admin');

INSERT INTO menus (id, menuName, route, icon, sortOrder) VALUES
  (1, 'Home',            '/home',            'home',   1),
  (2, 'User Management', '/user-management', 'users',  2),
  (3, 'Role Management', '/role-management', 'shield', 3),
  (4, 'Menu Management', '/menu-management', 'menu',   4);

-- SUPER_ADMIN: everything.
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable) VALUES
  (1, 1, 1, 1, 1),
  (2, 1, 1, 1, 1),
  (3, 1, 1, 1, 1),
  (4, 1, 1, 1, 1);

-- ADMIN: Home only, read-only.
INSERT INTO menu_roles_association (menuId, roleId, isReadable, isWritable, isDeletable) VALUES
  (1, 2, 1, 0, 0);

-- Users: create the first SUPER_ADMIN with the seed script so the password is hashed for you:
--   npm run seed -- <userName> <password> <email> [phone] [name]
