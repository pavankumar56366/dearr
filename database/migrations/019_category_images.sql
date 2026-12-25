-- =============================================================================
-- Dearr — Migration 019: Category Images
-- Database: Hostinger MySQL 8.x
-- Engine: InnoDB | Character Set: utf8mb4 | Collation: utf8mb4_unicode_ci
--
-- Strategy:
--   Safely and additively adds nullable `image_url` to `categories` so admins
--   can upload, edit, or remove custom category photos from the dashboard.
--   Idempotent via information_schema check.
--
-- Do NOT execute automatically against production. Run manually after backup.
-- =============================================================================

SET @has_image_url := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND COLUMN_NAME = 'image_url'
);
SET @sql_add_image_url := IF(@has_image_url = 0,
  'ALTER TABLE `categories` ADD COLUMN `image_url` VARCHAR(500) DEFAULT NULL AFTER `description`;',
  'SELECT "categories.image_url already exists";'
);
PREPARE s FROM @sql_add_image_url; EXECUTE s; DEALLOCATE PREPARE s;
