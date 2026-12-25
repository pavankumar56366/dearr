import "server-only";
import { query } from "./db";

export interface SchemaCapabilities {
  categoriesHasImageUrl: boolean;
  productsHasHasColors: boolean;
  productsHasCodEnabled: boolean;
  productsHasCodFee: boolean;
  productsHasDispatchLeadDays: boolean;
  productsHasDispatchTimelineText: boolean;
  productImagesHasColorId: boolean;
  variantsHasColorId: boolean;
  variantsHasSizeName: boolean;
  stockReservationsHasColorId: boolean;
  stockReservationsHasVariantId: boolean;
  ordersHasPaymentMethod: boolean;
  ordersHasCodFeeAmount: boolean;
  ordersHasAwbCode: boolean;
  ordersHasStockRestoredAt: boolean;
  reviewsHasShowOnHomepage: boolean;
  reviewsHasHomepageSortOrder: boolean;
  reviewsHasCustomerAvatarUrl: boolean;
  reviewsHasCustomerLifecycleCols: boolean;
  hasReviewImagesTable: boolean;
  hasReviewHelpfulVotesTable: boolean;
  hasReviewReportsTable: boolean;
  hasReviewRepliesTable: boolean;
  hasReviewModerationLogsTable: boolean;
  hasMarketingReviewsTable: boolean;
}

const ALL_FALSE_CAPABILITIES: SchemaCapabilities = {
  categoriesHasImageUrl: false,
  productsHasHasColors: false,
  productsHasCodEnabled: false,
  productsHasCodFee: false,
  productsHasDispatchLeadDays: false,
  productsHasDispatchTimelineText: false,
  productImagesHasColorId: false,
  variantsHasColorId: false,
  variantsHasSizeName: false,
  stockReservationsHasColorId: false,
  stockReservationsHasVariantId: false,
  ordersHasPaymentMethod: false,
  ordersHasCodFeeAmount: false,
  ordersHasAwbCode: false,
  ordersHasStockRestoredAt: false,
  reviewsHasShowOnHomepage: false,
  reviewsHasHomepageSortOrder: false,
  reviewsHasCustomerAvatarUrl: false,
  reviewsHasCustomerLifecycleCols: false,
  hasReviewImagesTable: false,
  hasReviewHelpfulVotesTable: false,
  hasReviewReportsTable: false,
  hasReviewRepliesTable: false,
  hasReviewModerationLogsTable: false,
  hasMarketingReviewsTable: false,
};

let cachedCapabilities: SchemaCapabilities | null = null;
let inFlightSync: Promise<SchemaCapabilities> | null = null;

export function invalidateSchemaCapabilitiesCache(): void {
  cachedCapabilities = null;
}

async function fetchSchemaSnapshot(): Promise<{
  tables: Set<string>;
  columns: Map<string, Set<string>>;
}> {
  const [tableRows, colRows] = await Promise.all([
    query<Array<{ TABLE_NAME?: string; table_name?: string }>>(
      `SELECT table_name AS TABLE_NAME
       FROM information_schema.TABLES
       WHERE table_schema = DATABASE()
         AND table_name IN (
           'categories', 'products', 'product_colors', 'product_images', 'product_variants',
           'stock_reservations', 'checkout_attempts', 'orders',
           'order_shipments', 'shipment_tracking_events', 'reviews', 'marketing_reviews',
           'review_images', 'review_helpful_votes', 'review_reports', 'review_replies',
           'review_moderation_logs'
         )`
    ),
    query<Array<{ TABLE_NAME?: string; COLUMN_NAME?: string; table_name?: string; column_name?: string }>>(
      `SELECT table_name AS TABLE_NAME, column_name AS COLUMN_NAME
       FROM information_schema.COLUMNS
       WHERE table_schema = DATABASE()
         AND table_name IN (
           'categories', 'products', 'product_images', 'product_variants',
           'stock_reservations', 'orders', 'order_shipments', 'reviews'
         )`
    ),
  ]);

  const tables = new Set<string>();
  for (const row of tableRows || []) {
    const name = row.TABLE_NAME || row.table_name;
    if (name) tables.add(name.toLowerCase());
  }

  const columns = new Map<string, Set<string>>();
  for (const row of colRows || []) {
    const tName = (row.TABLE_NAME || row.table_name || "").toLowerCase();
    const cName = (row.COLUMN_NAME || row.column_name || "").toLowerCase();
    if (!tName || !cName) continue;
    let set = columns.get(tName);
    if (!set) {
      set = new Set<string>();
      columns.set(tName, set);
    }
    set.add(cName);
  }

  return { tables, columns };
}

function hasCol(columns: Map<string, Set<string>>, table: string, col: string): boolean {
  return Boolean(columns.get(table.toLowerCase())?.has(col.toLowerCase()));
}

async function safeExecuteDdl(sql: string): Promise<void> {
  try {
    await query(sql);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // Ignore duplicate column / key / constraint errors from concurrent runs
    if (
      !msg.includes("Duplicate column") &&
      !msg.includes("Duplicate key") &&
      !msg.includes("already exists")
    ) {
      console.warn("[SchemaCompat] Non-fatal DDL skip:", msg);
    }
  }
}

function toCapabilities(columns: Map<string, Set<string>>, tables?: Set<string>): SchemaCapabilities {
  return {
    categoriesHasImageUrl: hasCol(columns, "categories", "image_url"),
    productsHasHasColors: hasCol(columns, "products", "has_colors"),
    productsHasCodEnabled: hasCol(columns, "products", "cod_enabled"),
    productsHasCodFee: hasCol(columns, "products", "cod_fee"),
    productsHasDispatchLeadDays: hasCol(columns, "products", "dispatch_lead_days"),
    productsHasDispatchTimelineText: hasCol(columns, "products", "dispatch_timeline_text"),
    productImagesHasColorId: hasCol(columns, "product_images", "color_id"),
    variantsHasColorId: hasCol(columns, "product_variants", "color_id"),
    variantsHasSizeName: hasCol(columns, "product_variants", "size_name"),
    stockReservationsHasColorId: hasCol(columns, "stock_reservations", "color_id"),
    stockReservationsHasVariantId: hasCol(columns, "stock_reservations", "variant_id"),
    ordersHasPaymentMethod: hasCol(columns, "orders", "payment_method"),
    ordersHasCodFeeAmount: hasCol(columns, "orders", "cod_fee_amount"),
    ordersHasAwbCode: hasCol(columns, "orders", "awb_code"),
    ordersHasStockRestoredAt: hasCol(columns, "orders", "stock_restored_at"),
    reviewsHasShowOnHomepage: hasCol(columns, "reviews", "show_on_homepage"),
    reviewsHasHomepageSortOrder: hasCol(columns, "reviews", "homepage_sort_order"),
    reviewsHasCustomerAvatarUrl: hasCol(columns, "reviews", "customer_avatar_url"),
    reviewsHasCustomerLifecycleCols:
      hasCol(columns, "reviews", "deleted_at") &&
      hasCol(columns, "reviews", "helpful_count") &&
      hasCol(columns, "reviews", "report_count") &&
      hasCol(columns, "reviews", "moderation_reason") &&
      hasCol(columns, "reviews", "has_pending_edit"),
    hasReviewImagesTable: Boolean(tables?.has("review_images")),
    hasReviewHelpfulVotesTable: Boolean(tables?.has("review_helpful_votes")),
    hasReviewReportsTable: Boolean(tables?.has("review_reports")),
    hasReviewRepliesTable: Boolean(tables?.has("review_replies")),
    hasReviewModerationLogsTable: Boolean(tables?.has("review_moderation_logs")),
    hasMarketingReviewsTable: Boolean(tables?.has("marketing_reviews")),
  };
}

function allRequiredPresent(caps: SchemaCapabilities, tables: Set<string>): boolean {
  return (
    caps.categoriesHasImageUrl &&
    caps.productsHasHasColors &&
    caps.productsHasCodEnabled &&
    caps.productsHasCodFee &&
    caps.productsHasDispatchLeadDays &&
    caps.productsHasDispatchTimelineText &&
    caps.productImagesHasColorId &&
    caps.variantsHasColorId &&
    caps.variantsHasSizeName &&
    caps.stockReservationsHasColorId &&
    caps.stockReservationsHasVariantId &&
    caps.ordersHasPaymentMethod &&
    caps.ordersHasCodFeeAmount &&
    caps.ordersHasAwbCode &&
    caps.ordersHasStockRestoredAt &&
    caps.reviewsHasShowOnHomepage &&
    caps.reviewsHasHomepageSortOrder &&
    caps.reviewsHasCustomerAvatarUrl &&
    caps.hasMarketingReviewsTable &&
    tables.has("product_colors") &&
    tables.has("stock_reservations") &&
    tables.has("order_shipments") &&
    tables.has("shipment_tracking_events")
  );
}

async function runSchemaSync(): Promise<SchemaCapabilities> {
  const initial = await fetchSchemaSnapshot();
  const initialCaps = toCapabilities(initial.columns, initial.tables);

  if (allRequiredPresent(initialCaps, initial.tables)) {
    cachedCapabilities = initialCaps;
    return initialCaps;
  }

  // Ensure categories.image_url (Migration 019)
  if (initial.tables.has("categories") && !initialCaps.categoriesHasImageUrl) {
    await safeExecuteDdl(
      "ALTER TABLE `categories` ADD COLUMN `image_url` VARCHAR(500) DEFAULT NULL AFTER `description`"
    );
  }

  // Ensure product_colors table exists (from Migration 006)
  if (!initial.tables.has("product_colors")) {
    await safeExecuteDdl(`
      CREATE TABLE IF NOT EXISTS \`product_colors\` (
        \`id\` CHAR(36) NOT NULL,
        \`product_id\` CHAR(36) NOT NULL,
        \`name\` VARCHAR(100) NOT NULL,
        \`slug\` VARCHAR(120) NOT NULL,
        \`hex\` VARCHAR(20) NOT NULL,
        \`sku\` VARCHAR(100) DEFAULT NULL,
        \`stock\` INT NOT NULL DEFAULT 0,
        \`reserved_stock\` INT NOT NULL DEFAULT 0,
        \`price_override\` DECIMAL(10,2) DEFAULT NULL,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_product_colors_sku\` (\`sku\`),
        KEY \`idx_product_colors_product_id\` (\`product_id\`),
        CONSTRAINT \`fk_product_colors_product\` FOREIGN KEY (\`product_id\`) REFERENCES \`products\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  // Ensure products additive columns (Migrations 006, 009, 014)
  if (initial.tables.has("products")) {
    if (!initialCaps.productsHasHasColors) {
      await safeExecuteDdl("ALTER TABLE `products` ADD COLUMN `has_colors` TINYINT(1) NOT NULL DEFAULT 0");
    }
    if (!initialCaps.productsHasCodEnabled) {
      await safeExecuteDdl("ALTER TABLE `products` ADD COLUMN `cod_enabled` TINYINT(1) NOT NULL DEFAULT 1");
    }
    if (!initialCaps.productsHasCodFee) {
      await safeExecuteDdl("ALTER TABLE `products` ADD COLUMN `cod_fee` DECIMAL(10,2) DEFAULT NULL");
    }
    if (!initialCaps.productsHasDispatchLeadDays) {
      await safeExecuteDdl("ALTER TABLE `products` ADD COLUMN `dispatch_lead_days` INT DEFAULT 2");
    }
    if (!initialCaps.productsHasDispatchTimelineText) {
      await safeExecuteDdl("ALTER TABLE `products` ADD COLUMN `dispatch_timeline_text` VARCHAR(100) DEFAULT NULL");
    }
  }

  // Ensure product_images.color_id (Migration 006)
  if (initial.tables.has("product_images") && !initialCaps.productImagesHasColorId) {
    await safeExecuteDdl("ALTER TABLE `product_images` ADD COLUMN `color_id` CHAR(36) DEFAULT NULL");
  }

  // Ensure product_variants color_id & size_name (Migration 012)
  if (initial.tables.has("product_variants")) {
    if (!initialCaps.variantsHasColorId) {
      await safeExecuteDdl("ALTER TABLE `product_variants` ADD COLUMN `color_id` CHAR(36) DEFAULT NULL");
    }
    if (!initialCaps.variantsHasSizeName) {
      await safeExecuteDdl("ALTER TABLE `product_variants` ADD COLUMN `size_name` VARCHAR(100) DEFAULT NULL");
    }
  }

  // Ensure stock_reservations table & columns (Migrations 006 & 012)
  if (!initial.tables.has("stock_reservations") && initial.tables.has("checkout_attempts")) {
    await safeExecuteDdl(`
      CREATE TABLE IF NOT EXISTS \`stock_reservations\` (
        \`id\` CHAR(36) NOT NULL,
        \`attempt_id\` CHAR(36) NOT NULL,
        \`product_id\` CHAR(36) NOT NULL,
        \`color_id\` CHAR(36) DEFAULT NULL,
        \`variant_id\` CHAR(36) DEFAULT NULL,
        \`quantity\` INT NOT NULL,
        \`status\` VARCHAR(32) NOT NULL DEFAULT 'active',
        \`expires_at\` DATETIME NOT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_stock_reservations_attempt\` (\`attempt_id\`),
        KEY \`idx_stock_reservations_color_status\` (\`color_id\`, \`status\`),
        KEY \`idx_stock_reservations_variant_status\` (\`variant_id\`, \`status\`),
        KEY \`idx_stock_reservations_status_expires\` (\`status\`, \`expires_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  } else if (initial.tables.has("stock_reservations")) {
    if (!initialCaps.stockReservationsHasColorId) {
      await safeExecuteDdl("ALTER TABLE `stock_reservations` ADD COLUMN `color_id` CHAR(36) DEFAULT NULL");
    }
    if (!initialCaps.stockReservationsHasVariantId) {
      await safeExecuteDdl("ALTER TABLE `stock_reservations` ADD COLUMN `variant_id` CHAR(36) DEFAULT NULL");
      await safeExecuteDdl(
        "ALTER TABLE `stock_reservations` ADD KEY `idx_stock_reservations_variant_status` (`variant_id`, `status`)"
      );
    }
  }

  // Ensure orders logistics & RTO columns (Migrations 013, 014, 015)
  if (initial.tables.has("orders")) {
    const orderCols = initial.columns.get("orders") || new Set<string>();
    const orderAlters: string[] = [];
    if (!orderCols.has("payment_method")) orderAlters.push("ADD COLUMN `payment_method` VARCHAR(50) DEFAULT 'prepaid'");
    if (!orderCols.has("shipping_base_amount")) orderAlters.push("ADD COLUMN `shipping_base_amount` DECIMAL(10,2) DEFAULT 0.00");
    if (!orderCols.has("shipping_markup_amount")) orderAlters.push("ADD COLUMN `shipping_markup_amount` DECIMAL(10,2) DEFAULT 0.00");
    if (!orderCols.has("shipping_courier_id")) orderAlters.push("ADD COLUMN `shipping_courier_id` INT DEFAULT NULL");
    if (!orderCols.has("shipping_courier_name")) orderAlters.push("ADD COLUMN `shipping_courier_name` VARCHAR(150) DEFAULT NULL");
    if (!orderCols.has("shipping_estimated_days")) orderAlters.push("ADD COLUMN `shipping_estimated_days` INT DEFAULT NULL");
    if (!orderCols.has("shipping_rate_source")) orderAlters.push("ADD COLUMN `shipping_rate_source` VARCHAR(50) DEFAULT 'standard'");
    if (!orderCols.has("cod_fee_amount")) orderAlters.push("ADD COLUMN `cod_fee_amount` DECIMAL(10,2) DEFAULT 0.00");
    if (!orderCols.has("cod_collected_at")) orderAlters.push("ADD COLUMN `cod_collected_at` DATETIME DEFAULT NULL");
    if (!orderCols.has("stock_restored_at")) orderAlters.push("ADD COLUMN `stock_restored_at` DATETIME DEFAULT NULL");
    if (!orderCols.has("rto_at")) orderAlters.push("ADD COLUMN `rto_at` DATETIME DEFAULT NULL");
    if (!orderCols.has("awb_code")) orderAlters.push("ADD COLUMN `awb_code` VARCHAR(100) DEFAULT NULL");
    if (!orderCols.has("courier_name")) orderAlters.push("ADD COLUMN `courier_name` VARCHAR(150) DEFAULT NULL");
    if (!orderCols.has("courier_status")) orderAlters.push("ADD COLUMN `courier_status` VARCHAR(50) DEFAULT NULL");
    if (orderAlters.length > 0) {
      await safeExecuteDdl(`ALTER TABLE \`orders\` ${orderAlters.join(", ")}`);
    }
  }

  // Ensure order_shipments & shipment_tracking_events (Migrations 013, 014)
  if (!initial.tables.has("order_shipments") && initial.tables.has("orders")) {
    await safeExecuteDdl(`
      CREATE TABLE IF NOT EXISTS \`order_shipments\` (
        \`id\` CHAR(36) NOT NULL,
        \`order_id\` CHAR(36) NOT NULL,
        \`shiprocket_order_id\` VARCHAR(100) DEFAULT NULL,
        \`shiprocket_shipment_id\` VARCHAR(100) DEFAULT NULL,
        \`awb_code\` VARCHAR(100) DEFAULT NULL,
        \`courier_id\` INT DEFAULT NULL,
        \`courier_name\` VARCHAR(150) DEFAULT NULL,
        \`shipment_actual_cost\` DECIMAL(10,2) DEFAULT NULL,
        \`status\` VARCHAR(50) NOT NULL DEFAULT 'NEW',
        \`pickup_location\` VARCHAR(100) NOT NULL DEFAULT 'Primary',
        \`pickup_scheduled_date\` DATETIME DEFAULT NULL,
        \`pickup_token\` VARCHAR(100) DEFAULT NULL,
        \`etd\` VARCHAR(50) DEFAULT NULL,
        \`label_url\` TEXT DEFAULT NULL,
        \`manifest_url\` TEXT DEFAULT NULL,
        \`tracking_url\` TEXT DEFAULT NULL,
        \`last_tracking_activity\` VARCHAR(255) DEFAULT NULL,
        \`last_tracking_at\` DATETIME DEFAULT NULL,
        \`raw_response\` JSON DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_order_shipments_order_id\` (\`order_id\`),
        UNIQUE KEY \`idx_order_shipments_awb\` (\`awb_code\`),
        KEY \`idx_order_shipments_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  } else if (
    initial.tables.has("order_shipments") &&
    !hasCol(initial.columns, "order_shipments", "shipment_actual_cost")
  ) {
    await safeExecuteDdl(
      "ALTER TABLE `order_shipments` ADD COLUMN `shipment_actual_cost` DECIMAL(10,2) DEFAULT NULL AFTER `courier_name`"
    );
  }

  if (!initial.tables.has("shipment_tracking_events") && initial.tables.has("orders")) {
    await safeExecuteDdl(`
      CREATE TABLE IF NOT EXISTS \`shipment_tracking_events\` (
        \`id\` CHAR(36) NOT NULL,
        \`order_id\` CHAR(36) NOT NULL,
        \`shipment_id\` CHAR(36) DEFAULT NULL,
        \`awb_code\` VARCHAR(100) NOT NULL,
        \`activity\` VARCHAR(255) NOT NULL,
        \`location\` VARCHAR(150) DEFAULT NULL,
        \`event_timestamp\` DATETIME NOT NULL,
        \`sr_status\` VARCHAR(50) DEFAULT NULL,
        \`raw_scan\` JSON DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`idx_tracking_event_unique\` (\`awb_code\`, \`activity\`, \`event_timestamp\`),
        KEY \`idx_tracking_order_id\` (\`order_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  // Ensure reviews homepage showcase columns (Migration 016)
  if (initial.tables.has("reviews")) {
    const reviewAlters: string[] = [];
    if (!initialCaps.reviewsHasShowOnHomepage) {
      reviewAlters.push("ADD COLUMN `show_on_homepage` TINYINT(1) NOT NULL DEFAULT 0 AFTER `status`");
    }
    if (!initialCaps.reviewsHasHomepageSortOrder) {
      reviewAlters.push("ADD COLUMN `homepage_sort_order` INT NOT NULL DEFAULT 0 AFTER `show_on_homepage`");
    }
    if (!initialCaps.reviewsHasCustomerAvatarUrl) {
      reviewAlters.push("ADD COLUMN `customer_avatar_url` VARCHAR(500) DEFAULT NULL AFTER `customer_email`");
    }
    if (reviewAlters.length > 0) {
      await safeExecuteDdl(`ALTER TABLE \`reviews\` ${reviewAlters.join(", ")}`);
    }
    if (!initialCaps.reviewsHasShowOnHomepage || !initialCaps.reviewsHasHomepageSortOrder) {
      await safeExecuteDdl(
        "ALTER TABLE `reviews` ADD KEY `idx_reviews_homepage_display` (`status`, `show_on_homepage`, `homepage_sort_order`)"
      );
    }
  }

  // Ensure marketing_reviews table exists (Migration 017)
  if (!initial.tables.has("marketing_reviews") && initial.tables.has("products")) {
    await safeExecuteDdl(`
      CREATE TABLE IF NOT EXISTS \`marketing_reviews\` (
        \`id\` CHAR(36) NOT NULL,
        \`product_id\` CHAR(36) NOT NULL,
        \`title\` VARCHAR(255) NOT NULL,
        \`content\` TEXT NOT NULL,
        \`badge_label\` ENUM('Promotional', 'Brand Highlight') NOT NULL DEFAULT 'Promotional',
        \`media_url\` VARCHAR(500) DEFAULT NULL,
        \`status\` ENUM('draft', 'published', 'disabled') NOT NULL DEFAULT 'draft',
        \`show_on_homepage\` TINYINT(1) NOT NULL DEFAULT 0,
        \`homepage_sort_order\` INT NOT NULL DEFAULT 0,
        \`created_by\` CHAR(36) DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_marketing_reviews_product_id\` (\`product_id\`),
        KEY \`idx_marketing_reviews_homepage\` (\`status\`, \`show_on_homepage\`, \`homepage_sort_order\`),
        KEY \`idx_marketing_reviews_created_by\` (\`created_by\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  const finalSnapshot = await fetchSchemaSnapshot();
  const finalCaps = toCapabilities(finalSnapshot.columns, finalSnapshot.tables);
  cachedCapabilities = finalCaps;
  return finalCaps;
}

/**
 * Ensures additive catalog & logistics schema columns exist on Hostinger MySQL
 * and returns exact column capabilities so callers never reference absent columns.
 */
export async function getSchemaCapabilities(): Promise<SchemaCapabilities> {
  if (cachedCapabilities) {
    return cachedCapabilities;
  }

  if (!inFlightSync) {
    inFlightSync = runSchemaSync()
      .catch((err) => {
        console.warn("[SchemaCompat] Failed to inspect schema:", err instanceof Error ? err.message : err);
        return ALL_FALSE_CAPABILITIES;
      })
      .finally(() => {
        inFlightSync = null;
      });
  }

  return inFlightSync;
}
