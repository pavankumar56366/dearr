import "server-only";
import { query, withTransaction } from "./db";
import { getSchemaCapabilities } from "./schema-compat";
import { normalizeImageUrl } from "@/lib/product-image";
import {
  listAdminMarketingReviews,
  listPublicHomepageMarketingReviews,
} from "./marketing-review";
import type {
  AdminMarketingReview,
  AdminReview,
  HomepageReviewItem,
  HomepageSelectionRef,
  HomepageShowcaseItem,
  MarketingReviewStatus,
  ReviewStatus,
} from "@/lib/admin-reviews";

export interface ReviewListFilters {
  search?: string;
  status?: ReviewStatus | "ALL";
  rating?: number | "ALL";
  productId?: string;
  homepageOnly?: boolean;
}

interface RawReviewRow {
  id: string;
  product_id: string;
  joined_product_id?: string | null;
  product_slug?: string | null;
  product_name?: string | null;
  product_is_active?: number | boolean | null;
  product_image?: string | null;
  user_id?: string | null;
  joined_customer_id?: string | null;
  customer_name: string;
  customer_email: string;
  customer_avatar_url?: string | null;
  rating: number;
  title: string;
  comment: string;
  status: ReviewStatus;
  show_on_homepage?: number | boolean | null;
  homepage_sort_order?: number | null;
  verified_purchase: number | boolean;
  admin_note?: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

const ALLOWED_REVIEW_STATUSES: readonly ReviewStatus[] = [
  "pending",
  "approved",
  "published",
  "rejected",
  "flagged",
  "hidden",
];

function sanitizeAvatarUrl(rawUrl: string | null | undefined): string | null {
  if (rawUrl === null || rawUrl === undefined) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw new Error("Customer avatar URL exceeds maximum length of 500 characters");
  }
  if (
    trimmed.startsWith("/") ||
    /^https:\/\//i.test(trimmed) ||
    /^http:\/\//i.test(trimmed)
  ) {
    return normalizeImageUrl(trimmed, "");
  }
  throw new Error("Customer avatar URL must be a site path (/...) or http(s) URL");
}

function mapRowToAdminReview(row: RawReviewRow): AdminReview {
  const productExists = Boolean(row.joined_product_id);
  const productIsActive = Boolean(productExists && Number(row.product_is_active) === 1);
  const productSlug = row.product_slug ? row.product_slug.trim() : null;
  const productAvailable = Boolean(productIsActive && productSlug);
  const normalizedProductImage = row.product_image
    ? normalizeImageUrl(row.product_image, "") || null
    : null;
  const normalizedAvatar = row.customer_avatar_url
    ? normalizeImageUrl(row.customer_avatar_url, "") || null
    : null;

  return {
    id: row.id,
    productId: row.product_id,
    productSlug,
    productName: row.product_name || "Unavailable Product",
    productImage: normalizedProductImage,
    productExists,
    productIsActive,
    productAvailable,
    customerId: row.user_id || "",
    customerExists: Boolean(row.joined_customer_id),
    customerName: row.customer_name || "Customer",
    customerEmail: row.customer_email || "",
    customerAvatarUrl: normalizedAvatar,
    rating: Number(row.rating || 5),
    title: row.title || "",
    comment: row.comment || "",
    status: row.status,
    showOnHomepage: Boolean(row.show_on_homepage),
    homepageSortOrder: Number(row.homepage_sort_order ?? 0),
    verifiedPurchase: Boolean(row.verified_purchase),
    adminNote: row.admin_note || undefined,
    createdAt:
      typeof row.created_at === "string"
        ? row.created_at
        : new Date(row.created_at).toISOString(),
    updatedAt:
      typeof row.updated_at === "string"
        ? row.updated_at
        : new Date(row.updated_at).toISOString(),
  };
}

function mapRowToHomepageReview(row: RawReviewRow): HomepageReviewItem {
  const productExists = Boolean(row.joined_product_id);
  const productIsActive = Boolean(productExists && Number(row.product_is_active) === 1);
  const productSlug = row.product_slug ? row.product_slug.trim() : null;
  const productAvailable = Boolean(productIsActive && productSlug);
  const productImage =
    productExists && row.product_image
      ? normalizeImageUrl(row.product_image, "") || null
      : null;

  return {
    kind: "customer",
    id: row.id,
    productId: row.product_id,
    productSlug: productAvailable ? productSlug : null,
    productName: productExists && row.product_name ? row.product_name : "Product unavailable",
    productImage,
    productAvailable,
    customerName: row.customer_name || "Verified Buyer",
    customerAvatarUrl: row.customer_avatar_url
      ? normalizeImageUrl(row.customer_avatar_url, "") || null
      : null,
    rating: Math.min(5, Math.max(1, Number(row.rating || 5))),
    title: row.title || "",
    comment: row.comment || "",
    verifiedPurchase: Boolean(row.verified_purchase),
    homepageSortOrder: Number(row.homepage_sort_order ?? 0),
  };
}

/**
 * Lists customer reviews from reviews table with real product and customer associations.
 * Parameterized queries only. Never leaks credentials.
 */
export async function listAdminReviews(filters?: ReviewListFilters): Promise<AdminReview[]> {
  const caps = await getSchemaCapabilities();
  const hasHomepageCols =
    caps.reviewsHasShowOnHomepage &&
    caps.reviewsHasHomepageSortOrder &&
    caps.reviewsHasCustomerAvatarUrl;

  const whereClauses: string[] = [];
  if (caps.reviewsHasCustomerLifecycleCols) {
    whereClauses.push("r.deleted_at IS NULL");
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: any[] = [];

  if (filters?.status && filters.status !== "ALL") {
    if (filters.status === "published") {
      whereClauses.push("r.status IN ('published', 'approved')");
    } else {
      whereClauses.push("r.status = ?");
      params.push(filters.status);
    }
  }

  if (filters?.rating && filters.rating !== "ALL") {
    whereClauses.push("r.rating = ?");
    params.push(filters.rating);
  }

  if (filters?.productId) {
    whereClauses.push("r.product_id = ?");
    params.push(filters.productId);
  }

  if (filters?.homepageOnly && hasHomepageCols) {
    whereClauses.push("r.show_on_homepage = 1");
  }

  if (filters?.search && filters.search.trim()) {
    const term = `%${filters.search.trim().toLowerCase()}%`;
    whereClauses.push(
      "(LOWER(r.customer_name) LIKE ? OR LOWER(r.customer_email) LIKE ? OR LOWER(r.title) LIKE ? OR LOWER(r.comment) LIKE ? OR LOWER(COALESCE(p.name, '')) LIKE ?)"
    );
    params.push(term, term, term, term, term);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

  const extraCols = hasHomepageCols
    ? `
      r.customer_avatar_url,
      r.show_on_homepage,
      r.homepage_sort_order,`
    : `
      NULL AS customer_avatar_url,
      0 AS show_on_homepage,
      0 AS homepage_sort_order,`;

  const sql = `
    SELECT 
      r.id,
      r.product_id,
      p.id AS joined_product_id,
      p.slug AS product_slug,
      p.name AS product_name,
      p.is_active AS product_is_active,
      (SELECT storage_path FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS product_image,
      r.user_id,
      u.id AS joined_customer_id,
      r.customer_name,
      r.customer_email,${extraCols}
      r.rating,
      r.title,
      r.comment,
      r.status,
      r.verified_purchase,
      r.admin_note,
      r.created_at,
      r.updated_at
    FROM reviews r
    LEFT JOIN products p ON p.id = r.product_id
    LEFT JOIN profiles u ON u.id = r.user_id
    ${whereSql}
    ORDER BY r.created_at DESC
  `;

  const rows = await query<RawReviewRow[]>(sql, params);
  return (rows || []).map(mapRowToAdminReview);
}

/**
 * Lists admin-selected, approved reviews ordered for the homepage "Our Clients Say" section.
 * Only returns reviews explicitly enabled (`status = 'approved'`) and selected (`show_on_homepage = 1`).
 * Never exposes customer email, internal user ID, or admin notes to the public storefront.
 */
export async function listPublicHomepageReviews(limit = 24): Promise<HomepageReviewItem[]> {
  const caps = await getSchemaCapabilities();
  if (!caps.reviewsHasShowOnHomepage || !caps.reviewsHasHomepageSortOrder) {
    return [];
  }

  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 50) : 24;
  const avatarSelect = caps.reviewsHasCustomerAvatarUrl
    ? "r.customer_avatar_url"
    : "NULL AS customer_avatar_url";

  const sql = `
    SELECT
      r.id,
      r.product_id,
      p.id AS joined_product_id,
      p.slug AS product_slug,
      p.name AS product_name,
      p.is_active AS product_is_active,
      (SELECT storage_path FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS product_image,
      r.customer_name,
      ${avatarSelect},
      r.rating,
      r.title,
      r.comment,
      r.verified_purchase,
      r.homepage_sort_order
    FROM reviews r
    LEFT JOIN products p ON p.id = r.product_id
    WHERE r.status IN ('approved', 'published')
      AND r.show_on_homepage = 1
      ${caps.reviewsHasCustomerLifecycleCols ? "AND r.deleted_at IS NULL" : ""}
    ORDER BY r.homepage_sort_order ASC, r.updated_at DESC, r.created_at DESC
    LIMIT ${safeLimit}
  `;

  const rows = await query<RawReviewRow[]>(sql);
  return (rows || []).map(mapRowToHomepageReview);
}

/**
 * Fetches unified homepage showcase cards combining admin-selected customer reviews
 * and published admin-created marketing highlights in exact curated sort order.
 */
export async function listPublicHomepageShowcase(
  limit = 24
): Promise<HomepageShowcaseItem[]> {
  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 50) : 24;
  const [customerItems, marketingItems] = await Promise.all([
    listPublicHomepageReviews(safeLimit),
    listPublicHomepageMarketingReviews(safeLimit),
  ]);

  return [...customerItems, ...marketingItems]
    .sort((a, b) => a.homepageSortOrder - b.homepageSortOrder)
    .slice(0, safeLimit);
}

/**
 * Retrieves a single review by UUID.
 */
export async function getAdminReviewById(id: string): Promise<AdminReview | null> {
  const cleanId = id?.trim();
  if (!cleanId) return null;

  const caps = await getSchemaCapabilities();
  const hasHomepageCols =
    caps.reviewsHasShowOnHomepage &&
    caps.reviewsHasHomepageSortOrder &&
    caps.reviewsHasCustomerAvatarUrl;

  const extraCols = hasHomepageCols
    ? `
      r.customer_avatar_url,
      r.show_on_homepage,
      r.homepage_sort_order,`
    : `
      NULL AS customer_avatar_url,
      0 AS show_on_homepage,
      0 AS homepage_sort_order,`;

  const sql = `
    SELECT 
      r.id,
      r.product_id,
      p.id AS joined_product_id,
      p.slug AS product_slug,
      p.name AS product_name,
      p.is_active AS product_is_active,
      (SELECT storage_path FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS product_image,
      r.user_id,
      u.id AS joined_customer_id,
      r.customer_name,
      r.customer_email,${extraCols}
      r.rating,
      r.title,
      r.comment,
      r.status,
      r.verified_purchase,
      r.admin_note,
      r.created_at,
      r.updated_at
    FROM reviews r
    LEFT JOIN products p ON p.id = r.product_id
    LEFT JOIN profiles u ON u.id = r.user_id
    WHERE r.id = ? ${caps.reviewsHasCustomerLifecycleCols ? "AND r.deleted_at IS NULL" : ""}
    LIMIT 1
  `;

  const rows = await query<RawReviewRow[]>(sql, [cleanId]);
  if (!rows || rows.length === 0) return null;

  return mapRowToAdminReview(rows[0]);
}

/**
 * Updates review moderation status, internal notes, homepage showcase state, or avatar URL.
 */
export async function updateAdminReview(
  id: string,
  updates: {
    status?: ReviewStatus;
    adminNote?: string;
    showOnHomepage?: boolean;
    homepageSortOrder?: number;
    customerAvatarUrl?: string | null;
  }
): Promise<AdminReview | null> {
  const cleanId = id?.trim();
  if (!cleanId) return null;

  const caps = await getSchemaCapabilities();
  const setClauses: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: any[] = [];

  if (updates.status !== undefined) {
    if (!ALLOWED_REVIEW_STATUSES.includes(updates.status)) {
      throw new Error(`Invalid review status: ${updates.status}`);
    }
    setClauses.push("status = ?");
    params.push(updates.status);
  }

  if (updates.adminNote !== undefined) {
    setClauses.push("admin_note = ?");
    params.push(updates.adminNote.trim() || null);
  }

  if (updates.showOnHomepage !== undefined && caps.reviewsHasShowOnHomepage) {
    setClauses.push("show_on_homepage = ?");
    params.push(updates.showOnHomepage ? 1 : 0);
  }

  if (updates.homepageSortOrder !== undefined && caps.reviewsHasHomepageSortOrder) {
    const orderVal = Number(updates.homepageSortOrder);
    if (!Number.isInteger(orderVal) || orderVal < 0 || orderVal > 10000) {
      throw new Error("homepageSortOrder must be a non-negative integer");
    }
    setClauses.push("homepage_sort_order = ?");
    params.push(orderVal);
  }

  if (updates.customerAvatarUrl !== undefined && caps.reviewsHasCustomerAvatarUrl) {
    setClauses.push("customer_avatar_url = ?");
    params.push(sanitizeAvatarUrl(updates.customerAvatarUrl));
  }

  if (setClauses.length > 0) {
    params.push(cleanId);
    await query(
      `UPDATE reviews SET ${setClauses.join(", ")}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      params
    );
  }

  return getAdminReviewById(cleanId);
}

/**
 * Atomically publishes admin-curated homepage showcase selection (both genuine customer
 * reviews and marketing highlights), unified display order, and status overrides.
 */
export async function updateHomepageReviewsSelection(input: {
  selectedIds?: string[];
  selectedItems?: HomepageSelectionRef[];
  statusOverrides?: Record<string, ReviewStatus>;
  customerStatusOverrides?: Record<string, ReviewStatus>;
  marketingStatusOverrides?: Record<string, MarketingReviewStatus>;
}): Promise<{
  reviews: AdminReview[];
  marketingReviews: AdminMarketingReview[];
}> {
  const caps = await getSchemaCapabilities();
  if (!caps.reviewsHasShowOnHomepage || !caps.reviewsHasHomepageSortOrder) {
    throw new Error("Homepage review columns are not available in database schema");
  }

  const hasUnifiedSelection = Array.isArray(input.selectedItems);
  const normalizedItems: HomepageSelectionRef[] = [];
  const seenKeys = new Set<string>();

  if (hasUnifiedSelection) {
    for (const item of input.selectedItems || []) {
      const cleanId = typeof item?.id === "string" ? item.id.trim() : "";
      const kind = item?.kind === "marketing" ? "marketing" : item?.kind === "customer" ? "customer" : null;
      if (!cleanId || !kind) continue;
      const key = `${kind}:${cleanId}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      normalizedItems.push({ kind, id: cleanId });
    }
  } else {
    for (const rawId of input.selectedIds || []) {
      const cleanId = typeof rawId === "string" ? rawId.trim() : "";
      if (!cleanId || seenKeys.has(`customer:${cleanId}`)) continue;
      seenKeys.add(`customer:${cleanId}`);
      normalizedItems.push({ kind: "customer", id: cleanId });
    }
  }

  const customerOverrides: Record<string, ReviewStatus> = {
    ...(input.statusOverrides || {}),
    ...(input.customerStatusOverrides || {}),
  };
  for (const [reviewId, nextStatus] of Object.entries(customerOverrides)) {
    if (!reviewId.trim() || !ALLOWED_REVIEW_STATUSES.includes(nextStatus)) {
      throw new Error(`Invalid status override for customer review ${reviewId}`);
    }
  }

  const marketingOverrides = input.marketingStatusOverrides || {};
  const allowedMarketingStatuses: readonly MarketingReviewStatus[] = ["draft", "published", "disabled"];
  for (const [mId, nextStatus] of Object.entries(marketingOverrides)) {
    if (!mId.trim() || !allowedMarketingStatuses.includes(nextStatus)) {
      throw new Error(`Invalid status override for marketing review ${mId}`);
    }
  }

  const selectedCustomerIds = normalizedItems.filter((i) => i.kind === "customer").map((i) => i.id);
  const selectedMarketingIds = normalizedItems.filter((i) => i.kind === "marketing").map((i) => i.id);

  await withTransaction(async (connection) => {
    for (const [reviewId, nextStatus] of Object.entries(customerOverrides)) {
      await connection.execute(
        "UPDATE reviews SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [nextStatus, reviewId.trim()]
      );
    }

    if (caps.hasMarketingReviewsTable) {
      for (const [mId, nextStatus] of Object.entries(marketingOverrides)) {
        await connection.execute(
          "UPDATE marketing_reviews SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
          [nextStatus, mId.trim()]
        );
      }
    }

    if (selectedCustomerIds.length === 0) {
      await connection.execute(
        "UPDATE reviews SET show_on_homepage = 0, homepage_sort_order = 0 WHERE show_on_homepage = 1"
      );
    } else {
      const placeholders = selectedCustomerIds.map(() => "?").join(", ");
      await connection.execute(
        `UPDATE reviews SET show_on_homepage = 0, homepage_sort_order = 0 WHERE show_on_homepage = 1 AND id NOT IN (${placeholders})`,
        selectedCustomerIds
      );
    }

    if (hasUnifiedSelection && caps.hasMarketingReviewsTable) {
      if (selectedMarketingIds.length === 0) {
        await connection.execute(
          "UPDATE marketing_reviews SET show_on_homepage = 0, homepage_sort_order = 0 WHERE show_on_homepage = 1"
        );
      } else {
        const placeholders = selectedMarketingIds.map(() => "?").join(", ");
        await connection.execute(
          `UPDATE marketing_reviews SET show_on_homepage = 0, homepage_sort_order = 0 WHERE show_on_homepage = 1 AND id NOT IN (${placeholders})`,
          selectedMarketingIds
        );
      }
    }

    for (let idx = 0; idx < normalizedItems.length; idx++) {
      const entry = normalizedItems[idx];
      if (entry.kind === "customer") {
        await connection.execute(
          "UPDATE reviews SET show_on_homepage = 1, homepage_sort_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
          [idx, entry.id]
        );
      } else if (caps.hasMarketingReviewsTable) {
        await connection.execute(
          "UPDATE marketing_reviews SET show_on_homepage = 1, homepage_sort_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
          [idx, entry.id]
        );
      }
    }
  });

  const [reviews, marketingReviews] = await Promise.all([
    listAdminReviews(),
    listAdminMarketingReviews(),
  ]);
  return { reviews, marketingReviews };
}
