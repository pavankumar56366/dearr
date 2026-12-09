-- =============================================================================
-- Dearr V1 — Migration 016: Homepage Testimonials & Review Curation Columns
-- Database: Hostinger MySQL 8.x
-- Purpose:
--   1. Allow admins to select/deselect approved reviews for the homepage
--      "Our Clients Say" showcase (`show_on_homepage`).
--   2. Persist exact admin-defined display order (`homepage_sort_order`).
--   3. Store optional verified customer profile image URLs (`customer_avatar_url`).
-- Safe & additive: Existing reviews keep status untouched and default to hidden
-- from homepage (`show_on_homepage = 0`) until explicitly selected by admin.
-- =============================================================================

ALTER TABLE `reviews`
  ADD COLUMN `show_on_homepage` TINYINT(1) NOT NULL DEFAULT 0 AFTER `status`,
  ADD COLUMN `homepage_sort_order` INT NOT NULL DEFAULT 0 AFTER `show_on_homepage`,
  ADD COLUMN `customer_avatar_url` VARCHAR(500) DEFAULT NULL AFTER `customer_email`,
  ADD KEY `idx_reviews_homepage_display` (`status`, `show_on_homepage`, `homepage_sort_order`);
