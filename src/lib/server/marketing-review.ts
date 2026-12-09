import "server-only";
import crypto from "crypto";
import { query } from "./db";
import { getSchemaCapabilities } from "./schema-compat";
import { normalizeImageUrl } from "@/lib/product-image";
import type {
  AdminMarketingReview,
  HomepageMarketingItem,
  MarketingBadgeLabel,
  MarketingReviewStatus,
} from "@/lib/admin-reviews";

export class MarketingReviewValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "MarketingReviewValidationError";
    this.statusCode = statusCode;
  }
}

export interface MarketingReviewListFilters {
  search?: string;
  status?: MarketingReviewStatus | "ALL";
  homepageOnly?: boolean;
}

interface RawMarketingReviewRow {
  id: string;
  product_id: string;
  joined_product_id?: string | null;
  product_slug?: string | null;
  product_name?: string | null;
  product_is_active?: number | boolean | null;
  product_image?: string | null;
  title: string;
  content: string;
  badge_label: MarketingBadgeLabel;
  media_url?: string | null;
  status: MarketingReviewStatus;
  show_on_homepage?: number | boolean | null;
  homepage_sort_order?: number | null;
  created_at: string | Date;
  updated_at: string | Date;
}

const ALLOWED_MARKETING_STATUSES: readonly MarketingReviewStatus[] = [
  "draft",
  "published",
  "disabled",
];

const ALLOWED_BADGE_LABELS: readonly MarketingBadgeLabel[] = [
  "Promotional",
  "Brand Highlight",
];

function sanitizeOptionalMediaUrl(rawUrl: string | null | undefined): string | null {
  if (rawUrl === null || rawUrl === undefined) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw new MarketingReviewValidationError("Image URL exceeds maximum length of 500 characters");
  }
  if (
    trimmed.startsWith("/") ||
    /^https:\/\//i.test(trimmed) ||
    /^http:\/\//i.test(trimmed)
  ) {
    return normalizeImageUrl(trimmed, "");
  }
  throw new MarketingReviewValidationError("Image URL must be a site path (/...) or http(s) URL");
}

function mapRowToAdminMarketingReview(row: RawMarketingReviewRow): AdminMarketingReview {
  const productExists = Boolean(row.joined_product_id);
  const productIsActive = Boolean(productExists && Number(row.product_is_active) === 1);
  const productSlug = row.product_slug ? row.product_slug.trim() : null;
  const productAvailable = Boolean(productIsActive && productSlug);

  return {
    id: row.id,
    productId: row.product_id,
    productSlug,
    productName: row.product_name || "Unavailable Product",
    productImage: row.product_image ? normalizeImageUrl(row.product_image, "") || null : null,
    productExists,
    productIsActive,
    productAvailable,
    title: row.title || "",
    content: row.content || "",
    badgeLabel: row.badge_label === "Brand Highlight" ? "Brand Highlight" : "Promotional",
    mediaUrl: row.media_url ? normalizeImageUrl(row.media_url, "") || null : null,
    status: row.status,
    showOnHomepage: Boolean(row.show_on_homepage),
    homepageSortOrder: Number(row.homepage_sort_order ?? 0),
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

function mapRowToHomepageMarketingItem(row: RawMarketingReviewRow): HomepageMarketingItem {
  const productExists = Boolean(row.joined_product_id);
  const productIsActive = Boolean(productExists && Number(row.product_is_active) === 1);
  const productSlug = row.product_slug ? row.product_slug.trim() : null;
  const productAvailable = Boolean(productIsActive && productSlug);

  return {
    kind: "marketing",
    id: row.id,
    productId: row.product_id,
    productSlug: productAvailable ? productSlug : null,
    productName: productExists && row.product_name ? row.product_name : "Product unavailable",
    productImage:
      productExists && row.product_image
        ? normalizeImageUrl(row.product_image, "") || null
        : null,
    productAvailable,
    title: row.title || "",
    content: row.content || "",
    badgeLabel: row.badge_label === "Brand Highlight" ? "Brand Highlight" : "Promotional",
    mediaUrl: row.media_url ? normalizeImageUrl(row.media_url, "") || null : null,
    homepageSortOrder: Number(row.homepage_sort_order ?? 0),
  };
}

async function assertProductExists(productId: string): Promise<string> {
  const cleanId = productId?.trim();
  if (!cleanId) {
    throw new MarketingReviewValidationError("A valid associated product ID is required");
  }
  const rows = await query<Array<{ id: string }>>(
    "SELECT id FROM products WHERE id = ? LIMIT 1",
    [cleanId]
  );
  if (!rows || rows.length === 0) {
    throw new MarketingReviewValidationError("Selected product does not exist", 400);
  }
  return rows[0].id;
}

async function getNextHomepageSortOrder(): Promise<number> {
  const caps = await getSchemaCapabilities();
  let maxCustomer = -1;
  let maxMarketing = -1;

  if (caps.reviewsHasShowOnHomepage && caps.reviewsHasHomepageSortOrder) {
    const [rRow] = await query<Array<{ maxOrder: number | null }>>(
      "SELECT COALESCE(MAX(homepage_sort_order), -1) AS maxOrder FROM reviews WHERE show_on_homepage = 1"
    );
    maxCustomer = Number(rRow?.maxOrder ?? -1);
  }

  if (caps.hasMarketingReviewsTable) {
    const [mRow] = await query<Array<{ maxOrder: number | null }>>(
      "SELECT COALESCE(MAX(homepage_sort_order), -1) AS maxOrder FROM marketing_reviews WHERE show_on_homepage = 1"
    );
    maxMarketing = Number(mRow?.maxOrder ?? -1);
  }

  return Math.max(maxCustomer, maxMarketing) + 1;
}

/**
 * Lists admin-created marketing reviews joined strictly with products & product_images.
 */
export async function listAdminMarketingReviews(
  filters?: MarketingReviewListFilters
): Promise<AdminMarketingReview[]> {
  const caps = await getSchemaCapabilities();
  if (!caps.hasMarketingReviewsTable) return [];

  const whereClauses: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: any[] = [];

  if (filters?.status && filters.status !== "ALL") {
    whereClauses.push("m.status = ?");
    params.push(filters.status);
  }

  if (filters?.homepageOnly) {
    whereClauses.push("m.show_on_homepage = 1");
  }

  if (filters?.search && filters.search.trim()) {
    const term = `%${filters.search.trim().toLowerCase()}%`;
    whereClauses.push(
      "(LOWER(m.title) LIKE ? OR LOWER(m.content) LIKE ? OR LOWER(COALESCE(p.name, '')) LIKE ?)"
    );
    params.push(term, term, term);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

  const rows = await query<RawMarketingReviewRow[]>(
    `SELECT
      m.id,
      m.product_id,
      p.id AS joined_product_id,
      p.slug AS product_slug,
      p.name AS product_name,
      p.is_active AS product_is_active,
      (SELECT storage_path FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS product_image,
      m.title,
      m.content,
      m.badge_label,
      m.media_url,
      m.status,
      m.show_on_homepage,
      m.homepage_sort_order,
      m.created_at,
      m.updated_at
     FROM marketing_reviews m
     LEFT JOIN products p ON p.id = m.product_id
     ${whereSql}
     ORDER BY m.created_at DESC`,
    params
  );

  return (rows || []).map(mapRowToAdminMarketingReview);
}

/**
 * Fetches published, homepage-selected marketing reviews for public display.
 */
export async function listPublicHomepageMarketingReviews(
  limit = 24
): Promise<HomepageMarketingItem[]> {
  const caps = await getSchemaCapabilities();
  if (!caps.hasMarketingReviewsTable) return [];

  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 50) : 24;

  const rows = await query<RawMarketingReviewRow[]>(
    `SELECT
      m.id,
      m.product_id,
      p.id AS joined_product_id,
      p.slug AS product_slug,
      p.name AS product_name,
      p.is_active AS product_is_active,
      (SELECT storage_path FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS product_image,
      m.title,
      m.content,
      m.badge_label,
      m.media_url,
      m.status,
      m.show_on_homepage,
      m.homepage_sort_order,
      m.created_at,
      m.updated_at
     FROM marketing_reviews m
     LEFT JOIN products p ON p.id = m.product_id
     WHERE m.status = 'published'
       AND m.show_on_homepage = 1
     ORDER BY m.homepage_sort_order ASC, m.updated_at DESC, m.created_at DESC
     LIMIT ${safeLimit}`
  );

  return (rows || []).map(mapRowToHomepageMarketingItem);
}

export async function getAdminMarketingReviewById(
  id: string
): Promise<AdminMarketingReview | null> {
  const cleanId = id?.trim();
  if (!cleanId) return null;

  const caps = await getSchemaCapabilities();
  if (!caps.hasMarketingReviewsTable) return null;

  const rows = await query<RawMarketingReviewRow[]>(
    `SELECT
      m.id,
      m.product_id,
      p.id AS joined_product_id,
      p.slug AS product_slug,
      p.name AS product_name,
      p.is_active AS product_is_active,
      (SELECT storage_path FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS product_image,
      m.title,
      m.content,
      m.badge_label,
      m.media_url,
      m.status,
      m.show_on_homepage,
      m.homepage_sort_order,
      m.created_at,
      m.updated_at
     FROM marketing_reviews m
     LEFT JOIN products p ON p.id = m.product_id
     WHERE m.id = ?
     LIMIT 1`,
    [cleanId]
  );

  if (!rows || rows.length === 0) return null;
  return mapRowToAdminMarketingReview(rows[0]);
}

export async function createAdminMarketingReview(
  input: {
    productId: string;
    title: string;
    content: string;
    badgeLabel?: MarketingBadgeLabel;
    mediaUrl?: string | null;
    status?: MarketingReviewStatus;
    showOnHomepage?: boolean;
  },
  createdByAdminId?: string
): Promise<AdminMarketingReview> {
  const caps = await getSchemaCapabilities();
  if (!caps.hasMarketingReviewsTable) {
    throw new MarketingReviewValidationError("marketing_reviews table is not available", 500);
  }

  const productId = await assertProductExists(input.productId);
  const title = input.title?.trim() || "";
  const content = input.content?.trim() || "";
  if (!title || title.length > 255) {
    throw new MarketingReviewValidationError("Display title is required (1–255 characters)");
  }
  if (!content || content.length > 2000) {
    throw new MarketingReviewValidationError("Promotional content is required (1–2000 characters)");
  }

  const badgeLabel: MarketingBadgeLabel =
    input.badgeLabel && ALLOWED_BADGE_LABELS.includes(input.badgeLabel)
      ? input.badgeLabel
      : "Promotional";

  const status: MarketingReviewStatus =
    input.status && ALLOWED_MARKETING_STATUSES.includes(input.status)
      ? input.status
      : "draft";

  const showOnHomepage = Boolean(input.showOnHomepage);
  const sortOrder = showOnHomepage ? await getNextHomepageSortOrder() : 0;
  const mediaUrl = sanitizeOptionalMediaUrl(input.mediaUrl);
  const id = crypto.randomUUID();

  await query(
    `INSERT INTO marketing_reviews
      (id, product_id, title, content, badge_label, media_url, status, show_on_homepage, homepage_sort_order, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      productId,
      title,
      content,
      badgeLabel,
      mediaUrl,
      status,
      showOnHomepage ? 1 : 0,
      sortOrder,
      createdByAdminId || null,
    ]
  );

  const created = await getAdminMarketingReviewById(id);
  if (!created) {
    throw new MarketingReviewValidationError("Created marketing review could not be retrieved", 500);
  }
  return created;
}

export async function updateAdminMarketingReview(
  id: string,
  updates: {
    productId?: string;
    title?: string;
    content?: string;
    badgeLabel?: MarketingBadgeLabel;
    mediaUrl?: string | null;
    status?: MarketingReviewStatus;
    showOnHomepage?: boolean;
    homepageSortOrder?: number;
  }
): Promise<AdminMarketingReview | null> {
  const cleanId = id?.trim();
  if (!cleanId) return null;

  const existing = await getAdminMarketingReviewById(cleanId);
  if (!existing) return null;

  const setClauses: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: any[] = [];

  if (updates.productId !== undefined) {
    const validProductId = await assertProductExists(updates.productId);
    setClauses.push("product_id = ?");
    params.push(validProductId);
  }

  if (updates.title !== undefined) {
    const title = updates.title.trim();
    if (!title || title.length > 255) {
      throw new MarketingReviewValidationError("Display title is required (1–255 characters)");
    }
    setClauses.push("title = ?");
    params.push(title);
  }

  if (updates.content !== undefined) {
    const content = updates.content.trim();
    if (!content || content.length > 2000) {
      throw new MarketingReviewValidationError("Promotional content is required (1–2000 characters)");
    }
    setClauses.push("content = ?");
    params.push(content);
  }

  if (updates.badgeLabel !== undefined) {
    if (!ALLOWED_BADGE_LABELS.includes(updates.badgeLabel)) {
      throw new MarketingReviewValidationError(`Invalid label: ${updates.badgeLabel}`);
    }
    setClauses.push("badge_label = ?");
    params.push(updates.badgeLabel);
  }

  if (updates.mediaUrl !== undefined) {
    setClauses.push("media_url = ?");
    params.push(sanitizeOptionalMediaUrl(updates.mediaUrl));
  }

  if (updates.status !== undefined) {
    if (!ALLOWED_MARKETING_STATUSES.includes(updates.status)) {
      throw new MarketingReviewValidationError(`Invalid status: ${updates.status}`);
    }
    setClauses.push("status = ?");
    params.push(updates.status);
  }

  if (updates.showOnHomepage !== undefined) {
    setClauses.push("show_on_homepage = ?");
    params.push(updates.showOnHomepage ? 1 : 0);
    if (updates.showOnHomepage && !existing.showOnHomepage && updates.homepageSortOrder === undefined) {
      const nextOrder = await getNextHomepageSortOrder();
      setClauses.push("homepage_sort_order = ?");
      params.push(nextOrder);
    }
  }

  if (updates.homepageSortOrder !== undefined) {
    const orderVal = Number(updates.homepageSortOrder);
    if (!Number.isInteger(orderVal) || orderVal < 0 || orderVal > 10000) {
      throw new MarketingReviewValidationError("homepageSortOrder must be a non-negative integer");
    }
    setClauses.push("homepage_sort_order = ?");
    params.push(orderVal);
  }

  if (setClauses.length > 0) {
    params.push(cleanId);
    await query(
      `UPDATE marketing_reviews SET ${setClauses.join(", ")}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      params
    );
  }

  return getAdminMarketingReviewById(cleanId);
}

export async function deleteAdminMarketingReview(id: string): Promise<boolean> {
  const cleanId = id?.trim();
  if (!cleanId) return false;
  const caps = await getSchemaCapabilities();
  if (!caps.hasMarketingReviewsTable) return false;

  const result = await query<{ affectedRows?: number }>(
    "DELETE FROM marketing_reviews WHERE id = ?",
    [cleanId]
  );
  return Number(result?.affectedRows ?? 0) > 0;
}
