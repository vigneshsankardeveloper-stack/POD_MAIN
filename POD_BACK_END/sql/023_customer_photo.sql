-- Profile photo of a shopper: storage key "customers/<sha256>.webp" (files in private/customers/, served to that shopper only).
ALTER TABLE customers ADD COLUMN photoKey VARCHAR(300) NULL AFTER name;
