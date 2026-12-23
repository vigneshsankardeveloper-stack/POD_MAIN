-- Profile photo of an admin user: storage key "users/<sha256>.webp" (files in private/users/, served to signed-in users only).
ALTER TABLE users ADD COLUMN photoKey VARCHAR(300) NULL AFTER dateOfBirth;
