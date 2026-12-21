-- =============================================================================
-- Dearr — Rollback for Migration 018: Customer Reviews & Ratings System
-- Database: Hostinger MySQL 8.x
--
-- WARNING:
--   Run ONLY after taking a full database backup and stopping application
--   traffic that uses the new tables/columns.
--   Drops ONLY the additive tables/columns introduced by Migration 018.
--   Preserves original `reviews` rows and Migration 016 homepage columns.
-- =============================================================================

-- Convert any new status values back into legacy equivalents before shrinking ENUM
UPDATE `reviews` SET `status` = 'approved' WHERE `status` = 'published';
UPDATE `reviews` SET `status` = 'rejected' WHERE `status` = 'hidden';

DROP TABLE IF EXISTS `review_moderation_logs`;
DROP TABLE IF EXISTS `review_replies`;
DROP TABLE IF EXISTS `review_reports`;
DROP TABLE IF EXISTS `review_helpful_votes`;
DROP TABLE IF EXISTS `review_images`;

ALTER TABLE `reviews`
  DROP FOREIGN KEY `fk_reviews_moderated_by`,
  DROP FOREIGN KEY `fk_reviews_order_item`,
  DROP INDEX `idx_reviews_order_item`,
  DROP INDEX `idx_reviews_product_status_helpful`,
  DROP INDEX `idx_reviews_product_status_rating`,
  DROP INDEX `idx_reviews_product_status_created`,
  DROP INDEX `uq_reviews_active_user_product`,
  DROP COLUMN `active_user_product_key`,
  DROP COLUMN `pending_edit_json`,
  DROP COLUMN `has_pending_edit`,
  DROP COLUMN `report_count`,
  DROP COLUMN `helpful_count`,
  DROP COLUMN `deleted_at`,
  DROP COLUMN `edited_at`,
  DROP COLUMN `moderated_at`,
  DROP COLUMN `moderated_by`,
  DROP COLUMN `moderation_reason`,
  DROP COLUMN `variant_label`,
  DROP COLUMN `order_item_id`,
  MODIFY COLUMN `status` ENUM('pending', 'approved', 'rejected', 'flagged')
    NOT NULL DEFAULT 'pending';
