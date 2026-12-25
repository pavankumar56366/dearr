-- =============================================================================
-- Dearr — Rollback for Migration 019: Category Images
-- WARNING: Permanently drops `categories.image_url` column values.
-- =============================================================================

SET @has_image_url := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND COLUMN_NAME = 'image_url'
);
SET @sql_drop_image_url := IF(@has_image_url > 0,
  'ALTER TABLE `categories` DROP COLUMN `image_url`;',
  'SELECT "categories.image_url does not exist";'
);
PREPARE s FROM @sql_drop_image_url; EXECUTE s; DEALLOCATE PREPARE s;
