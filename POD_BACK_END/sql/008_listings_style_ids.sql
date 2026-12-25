-- Sub types (styles) a listing is sold in. NULL = every active style of the product type.
ALTER TABLE listings ADD COLUMN styleIds JSON NULL AFTER defaultColourId;
