-- Blank product photos: one main image per style, and one per colour (used first when set).
ALTER TABLE product_styles ADD COLUMN imageKey VARCHAR(300) NULL;
ALTER TABLE style_colours ADD COLUMN imageKey VARCHAR(300) NULL;
