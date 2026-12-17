-- Employee ID is not used (this is not an employee application): drop the column and its unique key.
ALTER TABLE users
  DROP INDEX uq_users_employeeId,
  DROP COLUMN employeeId;
