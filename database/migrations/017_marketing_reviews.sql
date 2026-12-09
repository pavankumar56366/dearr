-- =============================================================================
-- Dearr V1 — Migration 017: Admin-Created Marketing Reviews / Promotional Highlights
-- Database: Hostinger MySQL 8.x
-- Purpose:
--   Stores admin-authored promotional product highlights separately from genuine
--   customer reviews while sharing homepage curation ordering via show_on_homepage
--   and homepage_sort_order, strictly referencing products(id).
-- =============================================================================

CREATE TABLE IF NOT EXISTS `marketing_reviews` (
  `id` CHAR(36) NOT NULL,
  `product_id` CHAR(36) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `content` TEXT NOT NULL,
  `badge_label` ENUM('Promotional', 'Brand Highlight') NOT NULL DEFAULT 'Promotional',
  `media_url` VARCHAR(500) DEFAULT NULL,
  `status` ENUM('draft', 'published', 'disabled') NOT NULL DEFAULT 'draft',
  `show_on_homepage` TINYINT(1) NOT NULL DEFAULT 0,
  `homepage_sort_order` INT NOT NULL DEFAULT 0,
  `created_by` CHAR(36) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_marketing_reviews_product_id` (`product_id`),
  KEY `idx_marketing_reviews_homepage` (`status`, `show_on_homepage`, `homepage_sort_order`),
  KEY `idx_marketing_reviews_created_by` (`created_by`),
  CONSTRAINT `fk_marketing_reviews_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_marketing_reviews_creator` FOREIGN KEY (`created_by`) REFERENCES `profiles` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
