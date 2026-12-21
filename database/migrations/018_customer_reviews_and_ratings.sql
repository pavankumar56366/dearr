-- =============================================================================
-- Dearr — Migration 018: Complete Customer Reviews & Ratings System
-- Database: Hostinger MySQL 8.x
-- Engine: InnoDB | Character Set: utf8mb4 | Collation: utf8mb4_unicode_ci
--
-- Strategy:
--   Safely and additively extends the existing `reviews` table (from Migrations
--   001 and 016) so existing homepage testimonials ("Our Clients Say") and
--   legacy `status = 'approved'` records remain 100% intact with zero data loss.
--   Marketing highlights remain isolated in `marketing_reviews` (Migration 017).
--
-- Published visibility contract:
--   Publicly visible reviews are rows with:
--     status IN ('published', 'approved') AND deleted_at IS NULL
--   New customer submissions start as status = 'pending'.
--   Edits to already-published reviews are staged in `pending_edit_json` with
--   `has_pending_edit = 1` so the previously approved version stays live until
--   an admin approves or rejects the edit.
--
-- Do NOT execute automatically against production. Run manually after backup.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend `reviews` status ENUM additively (preserves 'approved' & 'flagged')
-- -----------------------------------------------------------------------------
ALTER TABLE `reviews`
  MODIFY COLUMN `status` ENUM('pending', 'approved', 'published', 'rejected', 'flagged', 'hidden')
    NOT NULL DEFAULT 'pending';

-- -----------------------------------------------------------------------------
-- 2. Add customer review lifecycle & moderation columns to `reviews`
--    (Idempotent via information_schema checks)
-- -----------------------------------------------------------------------------
SET @has_order_item_id := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'order_item_id'
);
SET @sql_add_order_item_id := IF(@has_order_item_id = 0,
  'ALTER TABLE `reviews` ADD COLUMN `order_item_id` CHAR(36) DEFAULT NULL AFTER `user_id`;',
  'SELECT "reviews.order_item_id already exists";'
);
PREPARE s FROM @sql_add_order_item_id; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_variant_label := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'variant_label'
);
SET @sql_add_variant_label := IF(@has_variant_label = 0,
  'ALTER TABLE `reviews` ADD COLUMN `variant_label` VARCHAR(200) DEFAULT NULL AFTER `order_item_id`;',
  'SELECT "reviews.variant_label already exists";'
);
PREPARE s FROM @sql_add_variant_label; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_mod_reason := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'moderation_reason'
);
SET @sql_add_mod_reason := IF(@has_mod_reason = 0,
  'ALTER TABLE `reviews` ADD COLUMN `moderation_reason` TEXT DEFAULT NULL AFTER `admin_note`;',
  'SELECT "reviews.moderation_reason already exists";'
);
PREPARE s FROM @sql_add_mod_reason; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_mod_by := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'moderated_by'
);
SET @sql_add_mod_by := IF(@has_mod_by = 0,
  'ALTER TABLE `reviews` ADD COLUMN `moderated_by` CHAR(36) DEFAULT NULL AFTER `moderation_reason`;',
  'SELECT "reviews.moderated_by already exists";'
);
PREPARE s FROM @sql_add_mod_by; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_mod_at := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'moderated_at'
);
SET @sql_add_mod_at := IF(@has_mod_at = 0,
  'ALTER TABLE `reviews` ADD COLUMN `moderated_at` DATETIME DEFAULT NULL AFTER `moderated_by`;',
  'SELECT "reviews.moderated_at already exists";'
);
PREPARE s FROM @sql_add_mod_at; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_edited_at := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'edited_at'
);
SET @sql_add_edited_at := IF(@has_edited_at = 0,
  'ALTER TABLE `reviews` ADD COLUMN `edited_at` DATETIME DEFAULT NULL AFTER `updated_at`;',
  'SELECT "reviews.edited_at already exists";'
);
PREPARE s FROM @sql_add_edited_at; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_deleted_at := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'deleted_at'
);
SET @sql_add_deleted_at := IF(@has_deleted_at = 0,
  'ALTER TABLE `reviews` ADD COLUMN `deleted_at` DATETIME DEFAULT NULL AFTER `edited_at`;',
  'SELECT "reviews.deleted_at already exists";'
);
PREPARE s FROM @sql_add_deleted_at; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_helpful_count := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'helpful_count'
);
SET @sql_add_helpful_count := IF(@has_helpful_count = 0,
  'ALTER TABLE `reviews` ADD COLUMN `helpful_count` INT NOT NULL DEFAULT 0 AFTER `verified_purchase`;',
  'SELECT "reviews.helpful_count already exists";'
);
PREPARE s FROM @sql_add_helpful_count; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_report_count := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'report_count'
);
SET @sql_add_report_count := IF(@has_report_count = 0,
  'ALTER TABLE `reviews` ADD COLUMN `report_count` INT NOT NULL DEFAULT 0 AFTER `helpful_count`;',
  'SELECT "reviews.report_count already exists";'
);
PREPARE s FROM @sql_add_report_count; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_pending_edit_flag := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'has_pending_edit'
);
SET @sql_add_pending_edit_flag := IF(@has_pending_edit_flag = 0,
  'ALTER TABLE `reviews` ADD COLUMN `has_pending_edit` TINYINT(1) NOT NULL DEFAULT 0 AFTER `report_count`;',
  'SELECT "reviews.has_pending_edit already exists";'
);
PREPARE s FROM @sql_add_pending_edit_flag; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_pending_edit_json := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'pending_edit_json'
);
SET @sql_add_pending_edit_json := IF(@has_pending_edit_json = 0,
  'ALTER TABLE `reviews` ADD COLUMN `pending_edit_json` JSON DEFAULT NULL AFTER `has_pending_edit`;',
  'SELECT "reviews.pending_edit_json already exists";'
);
PREPARE s FROM @sql_add_pending_edit_json; EXECUTE s; DEALLOCATE PREPARE s;

-- Generated column enforcing at most ONE non-deleted review per (user_id, product_id)
-- Allows soft-deleted reviews to coexist with a fresh resubmission safely.
-- NOTE: Verify no pre-existing duplicate active (user_id, product_id) rows exist before running!
SET @has_active_key := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'active_user_product_key'
);
SET @sql_add_active_key := IF(@has_active_key = 0,
  'ALTER TABLE `reviews` ADD COLUMN `active_user_product_key` VARCHAR(80) GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL AND `user_id` IS NOT NULL THEN CONCAT(`user_id`, '':'', `product_id`) ELSE NULL END) VIRTUAL AFTER `deleted_at`;',
  'SELECT "reviews.active_user_product_key already exists";'
);
PREPARE s FROM @sql_add_active_key; EXECUTE s; DEALLOCATE PREPARE s;

-- -----------------------------------------------------------------------------
-- 3. Add Foreign Keys & Indexes on `reviews`
-- -----------------------------------------------------------------------------
SET @has_fk_order_item := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND CONSTRAINT_NAME = 'fk_reviews_order_item'
);
SET @sql_fk_order_item := IF(@has_fk_order_item = 0,
  'ALTER TABLE `reviews` ADD CONSTRAINT `fk_reviews_order_item` FOREIGN KEY (`order_item_id`) REFERENCES `order_items` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;',
  'SELECT "fk_reviews_order_item already exists";'
);
PREPARE s FROM @sql_fk_order_item; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_fk_mod_by := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND CONSTRAINT_NAME = 'fk_reviews_moderated_by'
);
SET @sql_fk_mod_by := IF(@has_fk_mod_by = 0,
  'ALTER TABLE `reviews` ADD CONSTRAINT `fk_reviews_moderated_by` FOREIGN KEY (`moderated_by`) REFERENCES `profiles` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;',
  'SELECT "fk_reviews_moderated_by already exists";'
);
PREPARE s FROM @sql_fk_mod_by; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_uq_active := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND INDEX_NAME = 'uq_reviews_active_user_product'
);
SET @sql_uq_active := IF(@has_uq_active = 0,
  'ALTER TABLE `reviews` ADD UNIQUE KEY `uq_reviews_active_user_product` (`active_user_product_key`);',
  'SELECT "uq_reviews_active_user_product already exists";'
);
PREPARE s FROM @sql_uq_active; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_idx_pub_created := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND INDEX_NAME = 'idx_reviews_product_status_created'
);
SET @sql_idx_pub_created := IF(@has_idx_pub_created = 0,
  'ALTER TABLE `reviews` ADD KEY `idx_reviews_product_status_created` (`product_id`, `status`, `deleted_at`, `created_at`);',
  'SELECT "idx_reviews_product_status_created already exists";'
);
PREPARE s FROM @sql_idx_pub_created; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_idx_pub_rating := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND INDEX_NAME = 'idx_reviews_product_status_rating'
);
SET @sql_idx_pub_rating := IF(@has_idx_pub_rating = 0,
  'ALTER TABLE `reviews` ADD KEY `idx_reviews_product_status_rating` (`product_id`, `status`, `deleted_at`, `rating`);',
  'SELECT "idx_reviews_product_status_rating already exists";'
);
PREPARE s FROM @sql_idx_pub_rating; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_idx_pub_helpful := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND INDEX_NAME = 'idx_reviews_product_status_helpful'
);
SET @sql_idx_pub_helpful := IF(@has_idx_pub_helpful = 0,
  'ALTER TABLE `reviews` ADD KEY `idx_reviews_product_status_helpful` (`product_id`, `status`, `deleted_at`, `helpful_count`);',
  'SELECT "idx_reviews_product_status_helpful already exists";'
);
PREPARE s FROM @sql_idx_pub_helpful; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_idx_order_item := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reviews' AND INDEX_NAME = 'idx_reviews_order_item'
);
SET @sql_idx_order_item := IF(@has_idx_order_item = 0,
  'ALTER TABLE `reviews` ADD KEY `idx_reviews_order_item` (`order_item_id`);',
  'SELECT "idx_reviews_order_item already exists";'
);
PREPARE s FROM @sql_idx_order_item; EXECUTE s; DEALLOCATE PREPARE s;

-- -----------------------------------------------------------------------------
-- 4. review_images (metadata only — binary files stored in private Hostinger dir)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `review_images` (
  `id` CHAR(36) NOT NULL,
  `review_id` CHAR(36) NOT NULL,
  `product_id` CHAR(36) NOT NULL,
  `storage_key` VARCHAR(255) NOT NULL,
  `thumb_storage_key` VARCHAR(255) DEFAULT NULL,
  `mime_type` ENUM('image/jpeg', 'image/png', 'image/webp') NOT NULL,
  `width` INT NOT NULL,
  `height` INT NOT NULL,
  `size_bytes` INT NOT NULL,
  `alt_text` VARCHAR(255) DEFAULT NULL,
  `sort_order` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `moderation_status` ENUM('pending', 'published', 'rejected') NOT NULL DEFAULT 'pending',
  `is_pending_revision` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `deleted_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_review_images_storage_key` (`storage_key`),
  KEY `idx_review_images_review_sort` (`review_id`, `deleted_at`, `sort_order`),
  KEY `idx_review_images_product_pub` (`product_id`, `moderation_status`, `deleted_at`, `created_at`),
  CONSTRAINT `chk_review_images_dims` CHECK (`width` > 0 AND `height` > 0),
  CONSTRAINT `chk_review_images_size` CHECK (`size_bytes` > 0 AND `size_bytes` <= 5242880),
  CONSTRAINT `fk_review_images_review` FOREIGN KEY (`review_id`) REFERENCES `reviews` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_review_images_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 5. review_helpful_votes (one vote per authenticated user per review)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `review_helpful_votes` (
  `id` CHAR(36) NOT NULL,
  `review_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_review_helpful_user` (`review_id`, `user_id`),
  KEY `idx_review_helpful_user_id` (`user_id`),
  CONSTRAINT `fk_review_helpful_review` FOREIGN KEY (`review_id`) REFERENCES `reviews` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_review_helpful_user` FOREIGN KEY (`user_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 6. review_reports (deduplicated per reporter per review)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `review_reports` (
  `id` CHAR(36) NOT NULL,
  `review_id` CHAR(36) NOT NULL,
  `reporter_user_id` CHAR(36) NOT NULL,
  `reason` ENUM('spam', 'offensive', 'fake', 'irrelevant', 'personal_info', 'other') NOT NULL,
  `details` VARCHAR(500) DEFAULT NULL,
  `status` ENUM('open', 'reviewed', 'dismissed') NOT NULL DEFAULT 'open',
  `resolved_by` CHAR(36) DEFAULT NULL,
  `resolved_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_review_report_user` (`review_id`, `reporter_user_id`),
  KEY `idx_review_reports_status` (`status`, `created_at`),
  KEY `idx_review_reports_reporter` (`reporter_user_id`),
  CONSTRAINT `fk_review_reports_review` FOREIGN KEY (`review_id`) REFERENCES `reviews` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_review_reports_reporter` FOREIGN KEY (`reporter_user_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_review_reports_resolver` FOREIGN KEY (`resolved_by`) REFERENCES `profiles` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 7. review_replies (official Dearr store response, max one per review)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `review_replies` (
  `id` CHAR(36) NOT NULL,
  `review_id` CHAR(36) NOT NULL,
  `admin_id` CHAR(36) DEFAULT NULL,
  `body` TEXT NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_review_reply_review` (`review_id`),
  KEY `idx_review_replies_admin` (`admin_id`),
  CONSTRAINT `fk_review_replies_review` FOREIGN KEY (`review_id`) REFERENCES `reviews` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_review_replies_admin` FOREIGN KEY (`admin_id`) REFERENCES `profiles` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 8. review_moderation_logs (dedicated review audit trail alongside audit_logs)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `review_moderation_logs` (
  `id` CHAR(36) NOT NULL,
  `review_id` CHAR(36) NOT NULL,
  `actor_id` CHAR(36) DEFAULT NULL,
  `action` VARCHAR(80) NOT NULL,
  `previous_status` VARCHAR(30) DEFAULT NULL,
  `next_status` VARCHAR(30) DEFAULT NULL,
  `reason` TEXT DEFAULT NULL,
  `metadata` JSON DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_review_mod_logs_review` (`review_id`, `created_at`),
  KEY `idx_review_mod_logs_actor` (`actor_id`),
  CONSTRAINT `fk_review_mod_logs_review` FOREIGN KEY (`review_id`) REFERENCES `reviews` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_review_mod_logs_actor` FOREIGN KEY (`actor_id`) REFERENCES `profiles` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
