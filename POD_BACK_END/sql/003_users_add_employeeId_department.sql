-- Employee ID (unique) and department for admin panel users.
ALTER TABLE users
  ADD COLUMN employeeId VARCHAR(50) NULL AFTER userName,
  ADD COLUMN department VARCHAR(100) NULL AFTER employeeId,
  ADD UNIQUE KEY uq_users_employeeId (employeeId);
