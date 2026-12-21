import "server-only";
import crypto from "crypto";
import type { PoolConnection } from "mysql2/promise";
import { query, withTransaction } from "./db";
import { getSchemaCapabilities } from "./schema-compat";
import { checkRateLimit } from "./settings";
import { logSecurityEvent } from "./security-log";
import { normalizeImageUrl } from "@/lib/product-image";
import {
  buildEmptyRatingSummary,
  buildRatingDistribution,
  evaluateOrderLineReviewEligibility,
  formatPrivacyDisplayName,
  getReviewAuthorInitials,
  hasPromptInjectionSignals,
  isPublishedReviewStatus,
  resolveSortAllowlist,
  REVIEW_GALLERY_DEFAULT_LIMIT,
  REVIEW_MAX_IMAGES,
  REVIEW_PAGE_SIZE_DEFAULT,
  REVIEW_PAGE_SIZE_MAX,
  type AdminCustomerReviewSummary,
  type AdminReviewDashboardStats,
  type AdminReviewModerationLogItem,
  type AdminReviewReportItem,
  type CustomerGalleryPhoto,
  type CustomerOwnReview,
  type CustomerReviewStatus,
  type ProductRatingSummary,
  type ProductReviewCardSummary,
  type PublicReviewImage,
  type PublicReviewItem,
  type PublicReviewReply,
  type ReviewEligibilityResponse,
  type ReviewModerationAction,
  type ReviewPendingEditSnapshot,
  type ReviewReportReason,
  type ReviewSortOption,
} from "@/lib/reviews";
import {
  deleteReviewImageFromPrivateStorage,
  readReviewImageFromPrivateStorage,
  saveReviewImageToPrivateStorage,
  type SanitizedReviewImage,
} from "./review-image-sanitizer";

export class CustomerReviewError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "CustomerReviewError";
    this.statusCode = statusCode;
  }
}

export interface UploadedReviewImagePair {
  main: SanitizedReviewImage;
  thumb?: SanitizedReviewImage | null;
  altText?: string | null;
}

export type { AdminCustomerReviewSummary };

export interface AdminCustomerReviewDetail extends AdminCustomerReviewSummary {
  images: Array<
    PublicReviewImage & {
      moderationStatus: "pending" | "published" | "rejected";
      isPendingRevision: boolean;
      sizeBytes: number;
    }
  >;
  reports: AdminReviewReportItem[];
  reply: (PublicReviewReply & { adminName: string | null }) | null;
  moderationLogs: AdminReviewModerationLogItem[];
}

export interface AdminReviewQueryFilters {
  search?: string;
  product?: string;
  customer?: string;
  status?: string;
  rating?: number;
  dateFrom?: string;
  dateTo?: string;
  reportedOnly?: boolean;
  withPhotosOnly?: boolean;
  pendingEditsOnly?: boolean;
  homepageOnly?: boolean;
  page?: number;
  pageSize?: number;
}

const PUBLISHED_SQL = "('published', 'approved')";

function toIso(val: Date | string | null | undefined): string {
  if (!val) return new Date(0).toISOString();
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function toIsoNullable(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function parsePendingEditJson(raw: unknown): ReviewPendingEditSnapshot | null {
  if (!raw) return null;
  try {
    const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== "object") return null;
    const candidate = obj as Record<string, unknown>;
    const rating = Number(candidate.rating);
    const description = typeof candidate.description === "string" ? candidate.description : "";
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !description) {
      return null;
    }
    return {
      rating,
      title: typeof candidate.title === "string" ? candidate.title : "",
      description,
      removeImageIds: Array.isArray(candidate.removeImageIds)
        ? candidate.removeImageIds.filter((id): id is string => typeof id === "string")
        : [],
      submittedAt:
        typeof candidate.submittedAt === "string"
          ? candidate.submittedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function buildImageUrls(id: string): { url: string; thumbUrl: string } {
  return {
    url: `/api/reviews/images/${encodeURIComponent(id)}`,
    thumbUrl: `/api/reviews/images/${encodeURIComponent(id)}?variant=thumb`,
  };
}

function formatVariantLabel(row: {
  color_name?: string | null;
  variant_name?: string | null;
}): string | null {
  const parts: string[] = [];
  const color = row.color_name?.trim();
  const variant = row.variant_name?.trim();
  if (color) parts.push(color);
  if (variant && variant.toLowerCase() !== color?.toLowerCase()) parts.push(variant);
  return parts.length > 0 ? parts.join(" · ").slice(0, 200) : null;
}

async function assertCustomerReviewSchema(): Promise<void> {
  const caps = await getSchemaCapabilities();
  if (!caps.reviewsHasCustomerLifecycleCols) {
    throw new CustomerReviewError(
      "Customer reviews database migration (018) has not been applied yet.",
      503
    );
  }
}

async function writeAuditAndModerationLog(
  conn: PoolConnection | null,
  params: {
    reviewId: string;
    actorId: string | null;
    action: string;
    previousStatus?: string | null;
    nextStatus?: string | null;
    reason?: string | null;
    metadata?: Record<string, unknown> | null;
  }
): Promise<void> {
  const caps = await getSchemaCapabilities();
  const exec = conn
    ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (sql: string, values: any[]) => conn.execute(sql, values)
    : // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (sql: string, values: any[]) => query(sql, values);

  try {
    if (caps.hasReviewModerationLogsTable) {
      await exec(
        `INSERT INTO review_moderation_logs
           (id, review_id, actor_id, action, previous_status, next_status, reason, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          crypto.randomUUID(),
          params.reviewId,
          params.actorId,
          params.action,
          params.previousStatus ?? null,
          params.nextStatus ?? null,
          params.reason ?? null,
          params.metadata ? JSON.stringify(params.metadata) : null,
        ]
      );
    }

    await exec(
      `INSERT INTO audit_logs (id, actor_id, action, entity, entity_id, details, created_at)
       VALUES (?, ?, ?, 'review', ?, ?, NOW())`,
      [
        crypto.randomUUID(),
        params.actorId,
        `review.${params.action}`,
        params.reviewId,
        JSON.stringify({
          previousStatus: params.previousStatus ?? null,
          nextStatus: params.nextStatus ?? null,
          reason: params.reason ?? null,
          ...(params.metadata || {}),
        }),
      ]
    );
  } catch (err) {
    console.warn("[CustomerReviews AuditLog] Failed to record audit entry:", err);
  }
}

/**
 * Resolves a product by either UUID (`id`) or URL `slug`.
 */
export async function resolveProductForReview(
  idOrSlug: string,
  includeInactive = false
): Promise<{ id: string; slug: string; name: string; isActive: boolean; image: string | null } | null> {
  const clean = (idOrSlug || "").trim();
  if (!clean || clean.length > 255) return null;

  const activeSql = includeInactive ? "" : "AND p.is_active = 1";
  const rows = await query<
    Array<{
      id: string;
      slug: string;
      name: string;
      is_active: number | boolean;
      primary_image: string | null;
    }>
  >(
    `SELECT
       p.id,
       p.slug,
       p.name,
       p.is_active,
       (SELECT pi.storage_path FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.created_at ASC LIMIT 1) AS primary_image
     FROM products p
     WHERE (p.id = ? OR LOWER(p.slug) = LOWER(?))
       ${activeSql}
     LIMIT 1`,
    [clean, clean]
  );

  if (!rows || rows.length === 0) return null;
  const row = rows[0];
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    isActive: Boolean(row.is_active),
    image: row.primary_image ? normalizeImageUrl(row.primary_image, "") || null : null,
  };
}

// ---------------------------------------------------------------------------
// Public Rating Summaries (Batch-Safe, Zero N+1)
// ---------------------------------------------------------------------------

export async function getProductRatingSummariesBatch(
  productIds: string[]
): Promise<Map<string, ProductReviewCardSummary>> {
  const map = new Map<string, ProductReviewCardSummary>();
  const uniqueIds = Array.from(
    new Set(productIds.map((id) => (id || "").trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return map;

  try {
    const caps = await getSchemaCapabilities();
    const deletedFilter = caps.reviewsHasCustomerLifecycleCols ? "AND deleted_at IS NULL" : "";
    const placeholders = uniqueIds.map(() => "?").join(", ");

    const rows = await query<
      Array<{ product_id: string; review_count: number | string; average_rating: number | string | null }>
    >(
      `SELECT
         product_id,
         COUNT(*) AS review_count,
         ROUND(AVG(rating), 2) AS average_rating
       FROM reviews
       WHERE product_id IN (${placeholders})
         AND status IN ${PUBLISHED_SQL}
         ${deletedFilter}
       GROUP BY product_id`,
      uniqueIds
    );

    for (const row of rows || []) {
      const reviewCount = Number(row.review_count || 0);
      const averageRating =
        reviewCount > 0 ? Math.round(Number(row.average_rating || 0) * 10) / 10 : 0;
      if (reviewCount > 0) {
        map.set(row.product_id, { averageRating, reviewCount });
      }
    }
  } catch (err) {
    console.warn("[getProductRatingSummariesBatch] Falling back without ratings:", err);
  }

  return map;
}

export async function attachRatingSummariesToProducts<T extends { id: string }>(
  products: T[]
): Promise<Array<T & { ratingSummary?: ProductReviewCardSummary | null }>> {
  if (!products || products.length === 0) return products;
  const summaries = await getProductRatingSummariesBatch(products.map((p) => p.id));
  return products.map((product) => ({
    ...product,
    ratingSummary: summaries.get(product.id) ?? null,
  }));
}

export async function getProductRatingSummary(
  productId: string
): Promise<ProductRatingSummary> {
  const cleanId = (productId || "").trim();
  if (!cleanId) return buildEmptyRatingSummary("");

  try {
    const caps = await getSchemaCapabilities();
    const deletedFilter = caps.reviewsHasCustomerLifecycleCols ? "AND r.deleted_at IS NULL" : "";

    const rows = await query<Array<{ rating: number; cnt: number | string }>>(
      `SELECT r.rating, COUNT(*) AS cnt
       FROM reviews r
       WHERE r.product_id = ?
         AND r.status IN ${PUBLISHED_SQL}
         ${deletedFilter}
       GROUP BY r.rating`,
      [cleanId]
    );

    const counts: Partial<Record<1 | 2 | 3 | 4 | 5, number>> = {};
    let total = 0;
    let sum = 0;

    for (const row of rows || []) {
      const star = Number(row.rating) as 1 | 2 | 3 | 4 | 5;
      const cnt = Number(row.cnt || 0);
      if (star >= 1 && star <= 5 && cnt > 0) {
        counts[star] = cnt;
        total += cnt;
        sum += star * cnt;
      }
    }

    let photoCount = 0;
    if (caps.hasReviewImagesTable && caps.reviewsHasCustomerLifecycleCols) {
      const photoRows = await query<Array<{ cnt: number | string }>>(
        `SELECT COUNT(*) AS cnt
         FROM review_images ri
         INNER JOIN reviews r ON r.id = ri.review_id
         WHERE ri.product_id = ?
           AND ri.moderation_status = 'published'
           AND ri.is_pending_revision = 0
           AND ri.deleted_at IS NULL
           AND r.status IN ${PUBLISHED_SQL}
           AND r.deleted_at IS NULL`,
        [cleanId]
      );
      photoCount = Number(photoRows?.[0]?.cnt || 0);
    }

    return {
      productId: cleanId,
      averageRating: total > 0 ? Math.round((sum / total) * 10) / 10 : 0,
      reviewCount: total,
      photoCount,
      distribution: buildRatingDistribution(counts, total),
    };
  } catch (err) {
    console.warn("[getProductRatingSummary] Fallback empty summary:", err);
    return buildEmptyRatingSummary(cleanId);
  }
}

export async function getPublishedProductPhotos(
  productId: string,
  limit = REVIEW_GALLERY_DEFAULT_LIMIT
): Promise<CustomerGalleryPhoto[]> {
  const cleanId = (productId || "").trim();
  if (!cleanId) return [];

  try {
    const caps = await getSchemaCapabilities();
    if (!caps.hasReviewImagesTable || !caps.reviewsHasCustomerLifecycleCols) {
      return [];
    }

    const safeLimit = Math.max(1, Math.min(limit, 100));
    const rows = await query<
      Array<{
        id: string;
        review_id: string;
        width: number;
        height: number;
        alt_text: string | null;
        customer_name: string;
        rating: number;
        created_at: Date | string;
      }>
    >(
      `SELECT
         ri.id,
         ri.review_id,
         ri.width,
         ri.height,
         ri.alt_text,
         r.customer_name,
         r.rating,
         ri.created_at
       FROM review_images ri
       INNER JOIN reviews r ON r.id = ri.review_id
       WHERE ri.product_id = ?
         AND ri.moderation_status = 'published'
         AND ri.is_pending_revision = 0
         AND ri.deleted_at IS NULL
         AND r.status IN ${PUBLISHED_SQL}
         AND r.deleted_at IS NULL
       ORDER BY ri.created_at DESC, ri.id DESC
       LIMIT ?`,
      [cleanId, safeLimit]
    );

    return (rows || []).map((row) => {
      const urls = buildImageUrls(row.id);
      const authorName = formatPrivacyDisplayName(row.customer_name);
      return {
        id: row.id,
        reviewId: row.review_id,
        url: urls.url,
        thumbUrl: urls.thumbUrl,
        width: Number(row.width || 0),
        height: Number(row.height || 0),
        altText: row.alt_text || `Customer photo by ${authorName}`,
        authorName,
        rating: Number(row.rating),
        createdAt: toIso(row.created_at),
      };
    });
  } catch (err) {
    console.warn("[getPublishedProductPhotos] Fallback empty gallery:", err);
    return [];
  }
}

export async function listPublishedProductReviews(
  productId: string,
  options?: {
    page?: number;
    pageSize?: number;
    sort?: ReviewSortOption | string | null;
    rating?: number | null;
    withPhotos?: boolean;
  },
  viewerUserId?: string | null
): Promise<{
  reviews: PublicReviewItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}> {
  const cleanId = (productId || "").trim();
  const page = Math.max(1, Math.floor(Number(options?.page || 1)));
  const pageSize = Math.max(
    1,
    Math.min(REVIEW_PAGE_SIZE_MAX, Math.floor(Number(options?.pageSize || REVIEW_PAGE_SIZE_DEFAULT)))
  );
  const offset = (page - 1) * pageSize;
  const sort = resolveSortAllowlist(options?.sort);

  if (!cleanId) {
    return {
      reviews: [],
      pagination: { page, pageSize, total: 0, totalPages: 0, hasMore: false },
    };
  }

  const caps = await getSchemaCapabilities();
  const hasLifecycle = caps.reviewsHasCustomerLifecycleCols;
  const hasImages = caps.hasReviewImagesTable && hasLifecycle;
  const hasHelpful = caps.hasReviewHelpfulVotesTable && hasLifecycle;
  const hasReplies = caps.hasReviewRepliesTable && hasLifecycle;

  const where: string[] = [
    "r.product_id = ?",
    `r.status IN ${PUBLISHED_SQL}`,
  ];
  const params: unknown[] = [cleanId];

  if (hasLifecycle) {
    where.push("r.deleted_at IS NULL");
  }

  if (options?.rating !== undefined && options?.rating !== null) {
    const star = Number(options.rating);
    if (Number.isInteger(star) && star >= 1 && star <= 5) {
      where.push("r.rating = ?");
      params.push(star);
    }
  }

  if (options?.withPhotos) {
    if (!hasImages) {
      return {
        reviews: [],
        pagination: { page, pageSize, total: 0, totalPages: 0, hasMore: false },
      };
    }
    where.push(
      `EXISTS (
         SELECT 1 FROM review_images ri
         WHERE ri.review_id = r.id
           AND ri.moderation_status = 'published'
           AND ri.is_pending_revision = 0
           AND ri.deleted_at IS NULL
       )`
    );
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;

  // Strict allowlist ORDER BY with deterministic r.id DESC tie-breaker
  let orderBySql = "r.created_at DESC, r.id DESC";
  if (sort === "helpful" && hasLifecycle) {
    orderBySql = "r.helpful_count DESC, r.created_at DESC, r.id DESC";
  } else if (sort === "highest") {
    orderBySql = "r.rating DESC, r.created_at DESC, r.id DESC";
  } else if (sort === "lowest") {
    orderBySql = "r.rating ASC, r.created_at DESC, r.id DESC";
  }

  const countRows = await query<Array<{ total: number | string }>>(
    `SELECT COUNT(*) AS total FROM reviews r ${whereSql}`,
    params
  );
  const total = Number(countRows?.[0]?.total || 0);
  const totalPages = Math.ceil(total / pageSize);

  if (total === 0) {
    return {
      reviews: [],
      pagination: { page, pageSize, total: 0, totalPages: 0, hasMore: false },
    };
  }

  const extraCols = hasLifecycle
    ? "r.variant_label, r.helpful_count, r.edited_at,"
    : "NULL AS variant_label, 0 AS helpful_count, NULL AS edited_at,";

  const rows = await query<
    Array<{
      id: string;
      product_id: string;
      user_id: string | null;
      customer_name: string;
      rating: number;
      title: string;
      comment: string;
      variant_label: string | null;
      verified_purchase: number | boolean;
      helpful_count: number;
      created_at: Date | string;
      edited_at: Date | string | null;
    }>
  >(
    `SELECT
       r.id,
       r.product_id,
       r.user_id,
       r.customer_name,
       r.rating,
       r.title,
       r.comment,
       ${extraCols}
       r.verified_purchase,
       r.created_at
     FROM reviews r
     ${whereSql}
     ORDER BY ${orderBySql}
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );

  const reviewIds = (rows || []).map((r) => r.id);
  const placeholders = reviewIds.map(() => "?").join(", ");

  const [imageRows, replyRows, voteRows] = await Promise.all([
    hasImages && reviewIds.length > 0
      ? query<
          Array<{
            id: string;
            review_id: string;
            width: number;
            height: number;
            alt_text: string | null;
          }>
        >(
          `SELECT id, review_id, width, height, alt_text
           FROM review_images
           WHERE review_id IN (${placeholders})
             AND moderation_status = 'published'
             AND is_pending_revision = 0
             AND deleted_at IS NULL
           ORDER BY sort_order ASC, created_at ASC`,
          reviewIds
        )
      : Promise.resolve([]),
    hasReplies && reviewIds.length > 0
      ? query<
          Array<{
            review_id: string;
            body: string;
            created_at: Date | string;
            updated_at: Date | string;
          }>
        >(
          `SELECT review_id, body, created_at, updated_at
           FROM review_replies
           WHERE review_id IN (${placeholders})`,
          reviewIds
        )
      : Promise.resolve([]),
    hasHelpful && viewerUserId && reviewIds.length > 0
      ? query<Array<{ review_id: string }>>(
          `SELECT review_id
           FROM review_helpful_votes
           WHERE review_id IN (${placeholders})
             AND user_id = ?`,
          [...reviewIds, viewerUserId]
        )
      : Promise.resolve([]),
  ]);

  const imagesByReview = new Map<string, PublicReviewImage[]>();
  for (const img of imageRows || []) {
    const urls = buildImageUrls(img.id);
    const list = imagesByReview.get(img.review_id) || [];
    list.push({
      id: img.id,
      url: urls.url,
      thumbUrl: urls.thumbUrl,
      width: Number(img.width || 0),
      height: Number(img.height || 0),
      altText: img.alt_text || "Customer review photo",
    });
    imagesByReview.set(img.review_id, list);
  }

  const repliesByReview = new Map<string, PublicReviewReply>();
  for (const rep of replyRows || []) {
    repliesByReview.set(rep.review_id, {
      body: rep.body,
      createdAt: toIso(rep.created_at),
      updatedAt: toIso(rep.updated_at),
    });
  }

  const votedSet = new Set((voteRows || []).map((v) => v.review_id));

  const reviews: PublicReviewItem[] = (rows || []).map((row) => {
    const authorName = formatPrivacyDisplayName(row.customer_name);
    return {
      id: row.id,
      productId: row.product_id,
      authorName,
      authorInitials: getReviewAuthorInitials(row.customer_name),
      rating: Math.min(5, Math.max(1, Number(row.rating || 5))),
      title: row.title || "",
      description: row.comment || "",
      variantLabel: row.variant_label || null,
      verifiedPurchase: Boolean(row.verified_purchase),
      helpfulCount: Math.max(0, Number(row.helpful_count || 0)),
      viewerHasVotedHelpful: votedSet.has(row.id),
      viewerIsOwner: Boolean(viewerUserId && row.user_id === viewerUserId),
      images: imagesByReview.get(row.id) || [],
      reply: repliesByReview.get(row.id) || null,
      createdAt: toIso(row.created_at),
      editedAt: toIsoNullable(row.edited_at),
    };
  });

  return {
    reviews,
    pagination: {
      page,
      pageSize,
      total,
      totalPages,
      hasMore: offset + reviews.length < total,
    },
  };
}

// ---------------------------------------------------------------------------
// Customer Eligibility & Own Reviews
// ---------------------------------------------------------------------------

async function loadImagesForOwnReviews(reviewIds: string[]): Promise<Map<string, PublicReviewImage[]>> {
  const map = new Map<string, PublicReviewImage[]>();
  const caps = await getSchemaCapabilities();
  if (!caps.hasReviewImagesTable || reviewIds.length === 0) return map;

  const placeholders = reviewIds.map(() => "?").join(", ");
  const rows = await query<
    Array<{ id: string; review_id: string; width: number; height: number; alt_text: string | null }>
  >(
    `SELECT id, review_id, width, height, alt_text
     FROM review_images
     WHERE review_id IN (${placeholders})
       AND deleted_at IS NULL
     ORDER BY is_pending_revision ASC, sort_order ASC, created_at ASC`,
    reviewIds
  );

  for (const row of rows || []) {
    const urls = buildImageUrls(row.id);
    const list = map.get(row.review_id) || [];
    list.push({
      id: row.id,
      url: urls.url,
      thumbUrl: urls.thumbUrl,
      width: Number(row.width || 0),
      height: Number(row.height || 0),
      altText: row.alt_text || "Uploaded review photo",
    });
    map.set(row.review_id, list);
  }
  return map;
}

async function loadRepliesForReviews(reviewIds: string[]): Promise<Map<string, PublicReviewReply>> {
  const map = new Map<string, PublicReviewReply>();
  const caps = await getSchemaCapabilities();
  if (!caps.hasReviewRepliesTable || reviewIds.length === 0) return map;

  const placeholders = reviewIds.map(() => "?").join(", ");
  const rows = await query<
    Array<{ review_id: string; body: string; created_at: Date | string; updated_at: Date | string }>
  >(
    `SELECT review_id, body, created_at, updated_at
     FROM review_replies
     WHERE review_id IN (${placeholders})`,
    reviewIds
  );
  for (const row of rows || []) {
    map.set(row.review_id, {
      body: row.body,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at),
    });
  }
  return map;
}

async function findEligibleDeliveredOrderItem(
  conn: PoolConnection | null,
  productId: string,
  userId: string
): Promise<
  | {
      eligible: true;
      orderItemId: string;
      variantLabel: string | null;
    }
  | {
      eligible: false;
      reason: "not_purchased" | "not_delivered" | "cancelled" | "rto" | "refunded";
      message: string;
    }
> {
  const caps = await getSchemaCapabilities();
  const rtoSelect = caps.ordersHasStockRestoredAt ? "o.rto_at" : "NULL AS rto_at";
  const paymentMethodSelect = caps.ordersHasPaymentMethod
    ? "o.payment_method"
    : "'prepaid' AS payment_method";

  const sql = `
    SELECT
      oi.id AS order_item_id,
      oi.variant_name,
      oi.color_name,
      o.status,
      o.payment_status,
      ${paymentMethodSelect},
      ${rtoSelect},
      o.delivered_at,
      o.created_at
    FROM order_items oi
    INNER JOIN orders o ON o.id = oi.order_id
    WHERE o.user_id = ?
      AND oi.product_id = ?
    ORDER BY
      (CASE WHEN o.status = 'delivered' THEN 0 ELSE 1 END) ASC,
      o.delivered_at DESC,
      o.created_at DESC
    LIMIT 20
  `;

  const rows = conn
    ? ((await conn.execute(sql, [userId, productId]))[0] as Array<Record<string, unknown>>)
    : await query<Array<Record<string, unknown>>>(sql, [userId, productId]);

  if (!rows || rows.length === 0) {
    return {
      eligible: false,
      reason: "not_purchased",
      message: "Reviews are available after purchasing and receiving this product.",
    };
  }

  let bestIneligibleReason: "not_delivered" | "cancelled" | "rto" | "refunded" = "not_delivered";
  for (const row of rows) {
    const evaluation = evaluateOrderLineReviewEligibility({
      status: String(row.status || ""),
      paymentStatus: String(row.payment_status || ""),
      paymentMethod: row.payment_method ? String(row.payment_method) : null,
      rtoAt: (row.rto_at as Date | string | null) ?? null,
    });
    if (evaluation.eligible) {
      return {
        eligible: true,
        orderItemId: String(row.order_item_id),
        variantLabel: formatVariantLabel({
          color_name: row.color_name as string | null,
          variant_name: row.variant_name as string | null,
        }),
      };
    }
    if (
      bestIneligibleReason === "not_delivered" &&
      evaluation.reason !== "not_delivered" &&
      evaluation.reason !== "eligible"
    ) {
      bestIneligibleReason = evaluation.reason;
    }
  }

  switch (bestIneligibleReason) {
    case "cancelled":
      return {
        eligible: false,
        reason: "cancelled",
        message: "Cancelled orders are not eligible for reviews.",
      };
    case "rto":
      return {
        eligible: false,
        reason: "rto",
        message: "Returned-to-origin (RTO) orders are not eligible for reviews.",
      };
    case "refunded":
      return {
        eligible: false,
        reason: "refunded",
        message: "Refunded or failed orders are not eligible for reviews.",
      };
    default:
      return {
        eligible: false,
        reason: "not_delivered",
        message: "You can review this product after your order has been delivered.",
      };
  }
}

async function getCustomerOwnReviewForProduct(
  productId: string,
  userId: string
): Promise<CustomerOwnReview | null> {
  const caps = await getSchemaCapabilities();
  const hasLifecycle = caps.reviewsHasCustomerLifecycleCols;
  const deletedFilter = hasLifecycle ? "AND r.deleted_at IS NULL" : "";
  const extraCols = hasLifecycle
    ? "r.variant_label, r.moderation_reason, r.has_pending_edit, r.pending_edit_json, r.helpful_count, r.edited_at,"
    : "NULL AS variant_label, NULL AS moderation_reason, 0 AS has_pending_edit, NULL AS pending_edit_json, 0 AS helpful_count, NULL AS edited_at,";

  const rows = await query<Array<Record<string, unknown>>>(
    `SELECT
       r.id,
       r.product_id,
       p.slug AS product_slug,
       p.name AS product_name,
       p.is_active AS product_is_active,
       (SELECT pi.storage_path FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.created_at ASC LIMIT 1) AS product_image,
       r.rating,
       r.title,
       r.comment,
       ${extraCols}
       r.verified_purchase,
       r.status,
       r.created_at,
       r.updated_at
     FROM reviews r
     LEFT JOIN products p ON p.id = r.product_id
     WHERE r.product_id = ?
       AND r.user_id = ?
       ${deletedFilter}
     ORDER BY r.created_at DESC
     LIMIT 1`,
    [productId, userId]
  );

  if (!rows || rows.length === 0) return null;
  const row = rows[0];
  const reviewId = String(row.id);
  const [imagesMap, repliesMap] = await Promise.all([
    loadImagesForOwnReviews([reviewId]),
    loadRepliesForReviews([reviewId]),
  ]);

  return mapRowToCustomerOwnReview(row, imagesMap.get(reviewId) || [], repliesMap.get(reviewId) || null);
}

function mapRowToCustomerOwnReview(
  row: Record<string, unknown>,
  images: PublicReviewImage[],
  reply: PublicReviewReply | null
): CustomerOwnReview {
  const productSlug = row.product_slug ? String(row.product_slug) : null;
  const productIsActive = Boolean(row.product_is_active);
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productSlug,
    productName: row.product_name ? String(row.product_name) : "Unavailable Product",
    productImage: row.product_image
      ? normalizeImageUrl(String(row.product_image), "") || null
      : null,
    productAvailable: Boolean(productSlug && productIsActive),
    rating: Number(row.rating || 5),
    title: String(row.title || ""),
    description: String(row.comment || ""),
    variantLabel: row.variant_label ? String(row.variant_label) : null,
    verifiedPurchase: Boolean(row.verified_purchase),
    status: String(row.status) as CustomerReviewStatus,
    moderationReason: row.moderation_reason ? String(row.moderation_reason) : null,
    hasPendingEdit: Boolean(row.has_pending_edit),
    pendingEdit: parsePendingEditJson(row.pending_edit_json),
    helpfulCount: Math.max(0, Number(row.helpful_count || 0)),
    images,
    reply,
    createdAt: toIso(row.created_at as Date | string),
    updatedAt: toIso(row.updated_at as Date | string),
    editedAt: toIsoNullable(row.edited_at as Date | string | null),
  };
}

export async function checkReviewEligibility(
  productId: string,
  userId: string | null
): Promise<ReviewEligibilityResponse> {
  if (!userId) {
    return {
      authenticated: false,
      eligible: false,
      reason: "unauthenticated",
      message: "Sign in to review products you've purchased and received.",
      variantLabel: null,
      existingReview: null,
    };
  }

  const caps = await getSchemaCapabilities();
  if (!caps.reviewsHasCustomerLifecycleCols) {
    return {
      authenticated: true,
      eligible: false,
      reason: "unavailable",
      message: "Customer reviews are currently unavailable while database upgrades complete.",
      variantLabel: null,
      existingReview: null,
    };
  }

  const existing = await getCustomerOwnReviewForProduct(productId, userId);
  if (existing) {
    return {
      authenticated: true,
      eligible: false,
      reason: "already_reviewed",
      message:
        existing.status === "pending"
          ? "Your review is awaiting approval."
          : existing.status === "rejected"
          ? existing.moderationReason || "Your review needs changes before it can be published."
          : existing.hasPendingEdit
          ? "Your edited review is awaiting approval. Your previously published review remains visible."
          : "You have already reviewed this product.",
      variantLabel: existing.variantLabel,
      existingReview: existing,
    };
  }

  const orderCheck = await findEligibleDeliveredOrderItem(null, productId, userId);
  if (!orderCheck.eligible) {
    return {
      authenticated: true,
      eligible: false,
      reason: orderCheck.reason,
      message: orderCheck.message,
      variantLabel: null,
      existingReview: null,
    };
  }

  return {
    authenticated: true,
    eligible: true,
    reason: "eligible",
    message: "Verified purchase confirmed. Share your experience!",
    variantLabel: orderCheck.variantLabel,
    existingReview: null,
  };
}

export async function listCustomerOwnReviews(userId: string): Promise<CustomerOwnReview[]> {
  const caps = await getSchemaCapabilities();
  const hasLifecycle = caps.reviewsHasCustomerLifecycleCols;
  const deletedFilter = hasLifecycle ? "AND r.deleted_at IS NULL" : "";
  const extraCols = hasLifecycle
    ? "r.variant_label, r.moderation_reason, r.has_pending_edit, r.pending_edit_json, r.helpful_count, r.edited_at,"
    : "NULL AS variant_label, NULL AS moderation_reason, 0 AS has_pending_edit, NULL AS pending_edit_json, 0 AS helpful_count, NULL AS edited_at,";

  const rows = await query<Array<Record<string, unknown>>>(
    `SELECT
       r.id,
       r.product_id,
       p.slug AS product_slug,
       p.name AS product_name,
       p.is_active AS product_is_active,
       (SELECT pi.storage_path FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.created_at ASC LIMIT 1) AS product_image,
       r.rating,
       r.title,
       r.comment,
       ${extraCols}
       r.verified_purchase,
       r.status,
       r.created_at,
       r.updated_at
     FROM reviews r
     LEFT JOIN products p ON p.id = r.product_id
     WHERE r.user_id = ?
       ${deletedFilter}
     ORDER BY r.created_at DESC, r.id DESC`,
    [userId]
  );

  if (!rows || rows.length === 0) return [];
  const reviewIds = rows.map((r) => String(r.id));
  const [imagesMap, repliesMap] = await Promise.all([
    loadImagesForOwnReviews(reviewIds),
    loadRepliesForReviews(reviewIds),
  ]);

  return rows.map((row) => {
    const id = String(row.id);
    return mapRowToCustomerOwnReview(row, imagesMap.get(id) || [], repliesMap.get(id) || null);
  });
}

// ---------------------------------------------------------------------------
// Customer Mutations (Create, Edit, Delete, Helpful, Report)
// ---------------------------------------------------------------------------

export async function createCustomerReview(params: {
  productId: string;
  user: { id: string; fullName: string; email: string };
  rating: number;
  title: string;
  description: string;
  images?: UploadedReviewImagePair[];
}): Promise<CustomerOwnReview> {
  await assertCustomerReviewSchema();

  const rl = await checkRateLimit(`review_create:${params.user.id}`, 8, 3600, true, true);
  if (!rl.allowed) {
    logSecurityEvent({
      event: "review_create_rate_limited",
      route: "/api/products/[slug]/reviews",
      userId: params.user.id,
      statusCode: 429,
    });
    throw new CustomerReviewError(
      `Too many review submissions. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`,
      429
    );
  }

  const flaggedPromptInjection =
    hasPromptInjectionSignals(params.title) || hasPromptInjectionSignals(params.description);
  if (flaggedPromptInjection) {
    logSecurityEvent({
      event: "review_prompt_injection_flagged",
      route: "/api/products/[slug]/reviews",
      userId: params.user.id,
      metadata: { productId: params.productId },
    });
  }
  const autoAdminNote = flaggedPromptInjection
    ? "[Security Flag] Potential prompt-injection phrasing detected. Review carefully before approving."
    : null;

  const uploadedImages = params.images || [];
  if (uploadedImages.length > REVIEW_MAX_IMAGES) {
    throw new CustomerReviewError(`You can upload at most ${REVIEW_MAX_IMAGES} images per review.`, 400);
  }

  // Persist sanitized images to private storage BEFORE DB commit; clean up on any failure
  const savedFiles: Array<{ storageKey: string; thumbStorageKey: string | null; pair: UploadedReviewImagePair }> = [];
  try {
    for (const pair of uploadedImages) {
      const saved = await saveReviewImageToPrivateStorage(pair.main, pair.thumb);
      savedFiles.push({ ...saved, pair });
    }

    const reviewId = crypto.randomUUID();
    await withTransaction(async (conn) => {
      // Lock customer's existing non-deleted review check & verify delivered purchase
      const [existingRows] = await conn.execute(
        `SELECT id FROM reviews
         WHERE user_id = ? AND product_id = ? AND deleted_at IS NULL
         LIMIT 1 FOR UPDATE`,
        [params.user.id, params.productId]
      );
      if (Array.isArray(existingRows) && existingRows.length > 0) {
        throw new CustomerReviewError(
          "You have already submitted a review for this product. You can edit your existing review instead.",
          409
        );
      }

      const orderCheck = await findEligibleDeliveredOrderItem(conn, params.productId, params.user.id);
      if (!orderCheck.eligible) {
        throw new CustomerReviewError(orderCheck.message, 403);
      }

      try {
        await conn.execute(
          `INSERT INTO reviews (
             id, product_id, user_id, order_item_id, variant_label,
             customer_name, customer_email, rating, title, comment,
             status, verified_purchase, show_on_homepage, homepage_sort_order,
             helpful_count, report_count, has_pending_edit, admin_note, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, 0, 0, 0, 0, 0, ?, NOW(), NOW())`,
          [
            reviewId,
            params.productId,
            params.user.id,
            orderCheck.orderItemId,
            orderCheck.variantLabel,
            params.user.fullName || "Verified Buyer",
            params.user.email,
            params.rating,
            params.title,
            params.description,
            autoAdminNote,
          ]
        );
      } catch (err: unknown) {
        const dbErr = err as { code?: string };
        if (dbErr?.code === "ER_DUP_ENTRY") {
          throw new CustomerReviewError(
            "You have already submitted a review for this product.",
            409
          );
        }
        throw err;
      }

      for (let idx = 0; idx < savedFiles.length; idx++) {
        const file = savedFiles[idx];
        await conn.execute(
          `INSERT INTO review_images (
             id, review_id, product_id, storage_key, thumb_storage_key,
             mime_type, width, height, size_bytes, alt_text,
             sort_order, moderation_status, is_pending_revision, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NOW())`,
          [
            crypto.randomUUID(),
            reviewId,
            params.productId,
            file.storageKey,
            file.thumbStorageKey,
            file.pair.main.mimeType,
            file.pair.main.width,
            file.pair.main.height,
            file.pair.main.sizeBytes,
            file.pair.altText?.slice(0, 255) || "Customer review photo",
            idx,
          ]
        );
      }

      await writeAuditAndModerationLog(conn, {
        reviewId,
        actorId: params.user.id,
        action: "submitted",
        previousStatus: null,
        nextStatus: "pending",
        metadata: {
          productId: params.productId,
          rating: params.rating,
          imageCount: savedFiles.length,
        },
      });
    });

    const created = await getCustomerOwnReviewForProduct(params.productId, params.user.id);
    if (!created) {
      throw new CustomerReviewError("Review could not be retrieved after submission.", 500);
    }
    return created;
  } catch (err) {
    // Cleanup orphaned uploaded files on any validation/DB/concurrency error
    await Promise.all(
      savedFiles.map((f) => deleteReviewImageFromPrivateStorage(f.storageKey, f.thumbStorageKey))
    );
    throw err;
  }
}

export async function updateCustomerReview(params: {
  reviewId: string;
  userId: string;
  rating?: number;
  title?: string;
  description?: string;
  removeImageIds?: string[];
  newImages?: UploadedReviewImagePair[];
}): Promise<{ review: CustomerOwnReview; productSlug: string | null }> {
  await assertCustomerReviewSchema();

  const rl = await checkRateLimit(`review_update:${params.userId}`, 20, 3600, true, true);
  if (!rl.allowed) {
    logSecurityEvent({
      event: "review_update_rate_limited",
      route: "/api/reviews/[id]",
      userId: params.userId,
      statusCode: 429,
    });
    throw new CustomerReviewError(
      "Too many review updates. Please wait before trying again.",
      429
    );
  }

  if (
    (params.title && hasPromptInjectionSignals(params.title)) ||
    (params.description && hasPromptInjectionSignals(params.description))
  ) {
    logSecurityEvent({
      event: "review_prompt_injection_flagged",
      route: "/api/reviews/[id]",
      userId: params.userId,
      metadata: { reviewId: params.reviewId },
    });
  }

  const savedFiles: Array<{ storageKey: string; thumbStorageKey: string | null; pair: UploadedReviewImagePair }> = [];
  const filesToDeleteAfterCommit: Array<{ storageKey: string; thumbStorageKey: string | null }> = [];
  let productId = "";
  let productSlug: string | null = null;

  try {
    for (const pair of params.newImages || []) {
      const saved = await saveReviewImageToPrivateStorage(pair.main, pair.thumb);
      savedFiles.push({ ...saved, pair });
    }

    await withTransaction(async (conn) => {
      const [rows] = await conn.execute(
        `SELECT r.*, p.slug AS product_slug
         FROM reviews r
         LEFT JOIN products p ON p.id = r.product_id
         WHERE r.id = ? AND r.deleted_at IS NULL
         LIMIT 1 FOR UPDATE`,
        [params.reviewId]
      );
      const list = rows as Array<Record<string, unknown>>;
      if (!list || list.length === 0) {
        throw new CustomerReviewError("Review not found.", 404);
      }

      const existing = list[0];
      if (existing.user_id !== params.userId) {
        throw new CustomerReviewError("You can only edit your own reviews.", 403);
      }

      productId = String(existing.product_id);
      productSlug = existing.product_slug ? String(existing.product_slug) : null;
      const currentStatus = String(existing.status) as CustomerReviewStatus;
      const isLive = isPublishedReviewStatus(currentStatus);

      // Count active images to enforce REVIEW_MAX_IMAGES strictly
      const [imgRows] = await conn.execute(
        `SELECT id, storage_key, thumb_storage_key, is_pending_revision, sort_order
         FROM review_images
         WHERE review_id = ? AND deleted_at IS NULL`,
        [params.reviewId]
      );
      const currentImages = imgRows as Array<{
        id: string;
        storage_key: string;
        thumb_storage_key: string | null;
        is_pending_revision: number;
        sort_order: number;
      }>;

      const removeSet = new Set(params.removeImageIds || []);
      const survivingCount = currentImages.filter((img) => !removeSet.has(img.id)).length;
      if (survivingCount + savedFiles.length > REVIEW_MAX_IMAGES) {
        throw new CustomerReviewError(
          `Maximum ${REVIEW_MAX_IMAGES} images are allowed per review.`,
          400
        );
      }

      if (isLive) {
        // Keep the previously published version visible while the edit awaits moderation
        const existingPending = parsePendingEditJson(existing.pending_edit_json);
        const mergedRemoveIds = Array.from(
          new Set([...(existingPending?.removeImageIds || []), ...Array.from(removeSet)])
        ).filter((id) => currentImages.some((img) => img.id === id && img.is_pending_revision === 0));

        // Remove any previously staged pending-revision images requested for removal
        for (const img of currentImages) {
          if (removeSet.has(img.id) && img.is_pending_revision === 1) {
            await conn.execute(
              "UPDATE review_images SET deleted_at = NOW() WHERE id = ? AND review_id = ?",
              [img.id, params.reviewId]
            );
            filesToDeleteAfterCommit.push({
              storageKey: img.storage_key,
              thumbStorageKey: img.thumb_storage_key,
            });
          }
        }

        const pendingSnapshot: ReviewPendingEditSnapshot = {
          rating: params.rating ?? existingPending?.rating ?? Number(existing.rating),
          title: params.title ?? existingPending?.title ?? String(existing.title || ""),
          description:
            params.description ?? existingPending?.description ?? String(existing.comment || ""),
          removeImageIds: mergedRemoveIds,
          submittedAt: new Date().toISOString(),
        };

        await conn.execute(
          `UPDATE reviews
           SET has_pending_edit = 1,
               pending_edit_json = ?,
               edited_at = NOW(),
               updated_at = NOW()
           WHERE id = ?`,
          [JSON.stringify(pendingSnapshot), params.reviewId]
        );

        let sortBase = currentImages.reduce((m, i) => Math.max(m, i.sort_order + 1), 0);
        for (const file of savedFiles) {
          await conn.execute(
            `INSERT INTO review_images (
               id, review_id, product_id, storage_key, thumb_storage_key,
               mime_type, width, height, size_bytes, alt_text,
               sort_order, moderation_status, is_pending_revision, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, NOW())`,
            [
              crypto.randomUUID(),
              params.reviewId,
              productId,
              file.storageKey,
              file.thumbStorageKey,
              file.pair.main.mimeType,
              file.pair.main.width,
              file.pair.main.height,
              file.pair.main.sizeBytes,
              file.pair.altText?.slice(0, 255) || "Customer review photo",
              sortBase++,
            ]
          );
        }

        await writeAuditAndModerationLog(conn, {
          reviewId: params.reviewId,
          actorId: params.userId,
          action: "edit_submitted_for_moderation",
          previousStatus: currentStatus,
          nextStatus: currentStatus,
          metadata: {
            newImages: savedFiles.length,
            removedImageCount: removeSet.size,
          },
        });
      } else {
        // Pending / rejected / hidden review: update directly and resubmit as pending
        for (const img of currentImages) {
          if (removeSet.has(img.id)) {
            await conn.execute(
              "UPDATE review_images SET deleted_at = NOW() WHERE id = ? AND review_id = ?",
              [img.id, params.reviewId]
            );
            filesToDeleteAfterCommit.push({
              storageKey: img.storage_key,
              thumbStorageKey: img.thumb_storage_key,
            });
          }
        }

        const nextRating = params.rating ?? Number(existing.rating);
        const nextTitle = params.title ?? String(existing.title || "");
        const nextComment = params.description ?? String(existing.comment || "");

        await conn.execute(
          `UPDATE reviews
           SET rating = ?,
               title = ?,
               comment = ?,
               status = 'pending',
               moderation_reason = NULL,
               has_pending_edit = 0,
               pending_edit_json = NULL,
               edited_at = NOW(),
               updated_at = NOW()
           WHERE id = ?`,
          [nextRating, nextTitle, nextComment, params.reviewId]
        );

        let sortBase = currentImages.reduce((m, i) => Math.max(m, i.sort_order + 1), 0);
        for (const file of savedFiles) {
          await conn.execute(
            `INSERT INTO review_images (
               id, review_id, product_id, storage_key, thumb_storage_key,
               mime_type, width, height, size_bytes, alt_text,
               sort_order, moderation_status, is_pending_revision, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NOW())`,
            [
              crypto.randomUUID(),
              params.reviewId,
              productId,
              file.storageKey,
              file.thumbStorageKey,
              file.pair.main.mimeType,
              file.pair.main.width,
              file.pair.main.height,
              file.pair.main.sizeBytes,
              file.pair.altText?.slice(0, 255) || "Customer review photo",
              sortBase++,
            ]
          );
        }

        await writeAuditAndModerationLog(conn, {
          reviewId: params.reviewId,
          actorId: params.userId,
          action: "resubmitted",
          previousStatus: currentStatus,
          nextStatus: "pending",
          metadata: {
            newImages: savedFiles.length,
            removedImageCount: removeSet.size,
          },
        });
      }
    });

    // Clean up deleted physical files after transaction commit
    await Promise.all(
      filesToDeleteAfterCommit.map((f) =>
        deleteReviewImageFromPrivateStorage(f.storageKey, f.thumbStorageKey)
      )
    );

    const updated = await getCustomerOwnReviewForProduct(productId, params.userId);
    if (!updated) {
      throw new CustomerReviewError("Review not found after update.", 404);
    }
    return { review: updated, productSlug };
  } catch (err) {
    await Promise.all(
      savedFiles.map((f) => deleteReviewImageFromPrivateStorage(f.storageKey, f.thumbStorageKey))
    );
    throw err;
  }
}

export async function deleteCustomerReview(
  reviewId: string,
  actorUserId: string,
  isAdmin: boolean
): Promise<{ deleted: boolean; productSlug: string | null }> {
  await assertCustomerReviewSchema();

  const filesToDelete: Array<{ storageKey: string; thumbStorageKey: string | null }> = [];
  let productSlug: string | null = null;

  await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT r.id, r.user_id, r.status, p.slug AS product_slug
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       WHERE r.id = ? AND r.deleted_at IS NULL
       LIMIT 1 FOR UPDATE`,
      [reviewId]
    );
    const list = rows as Array<{
      id: string;
      user_id: string | null;
      status: string;
      product_slug: string | null;
    }>;
    if (!list || list.length === 0) {
      throw new CustomerReviewError("Review not found.", 404);
    }
    const existing = list[0];
    if (!isAdmin && existing.user_id !== actorUserId) {
      throw new CustomerReviewError("You do not have permission to delete this review.", 403);
    }
    productSlug = existing.product_slug || null;

    const [imgRows] = await conn.execute(
      `SELECT id, storage_key, thumb_storage_key
       FROM review_images
       WHERE review_id = ? AND deleted_at IS NULL`,
      [reviewId]
    );
    for (const img of imgRows as Array<{ id: string; storage_key: string; thumb_storage_key: string | null }>) {
      filesToDelete.push({
        storageKey: img.storage_key,
        thumbStorageKey: img.thumb_storage_key,
      });
    }

    await conn.execute(
      "UPDATE review_images SET deleted_at = NOW() WHERE review_id = ? AND deleted_at IS NULL",
      [reviewId]
    );
    await conn.execute(
      `UPDATE reviews
       SET deleted_at = NOW(),
           show_on_homepage = 0,
           has_pending_edit = 0,
           pending_edit_json = NULL,
           updated_at = NOW()
       WHERE id = ?`,
      [reviewId]
    );

    await writeAuditAndModerationLog(conn, {
      reviewId,
      actorId: actorUserId,
      action: isAdmin ? "admin_deleted" : "customer_deleted",
      previousStatus: existing.status,
      nextStatus: "deleted",
    });
  });

  await Promise.all(
    filesToDelete.map((f) => deleteReviewImageFromPrivateStorage(f.storageKey, f.thumbStorageKey))
  );

  return { deleted: true, productSlug };
}

export async function toggleHelpfulVote(
  reviewId: string,
  userId: string,
  mode: "add" | "remove"
): Promise<{ helpfulCount: number; voted: boolean }> {
  await assertCustomerReviewSchema();

  const rl = await checkRateLimit(`review_helpful:${userId}`, 60, 600);
  if (!rl.allowed) {
    throw new CustomerReviewError("Please slow down before voting again.", 429);
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT id, user_id, status FROM reviews
       WHERE id = ? AND deleted_at IS NULL
       LIMIT 1 FOR UPDATE`,
      [reviewId]
    );
    const list = rows as Array<{ id: string; user_id: string | null; status: string }>;
    if (!list || list.length === 0 || !isPublishedReviewStatus(list[0].status)) {
      throw new CustomerReviewError("Review not found.", 404);
    }

    if (mode === "add" && list[0].user_id === userId) {
      throw new CustomerReviewError("You cannot mark your own review as helpful.", 403);
    }

    if (mode === "add") {
      try {
        await conn.execute(
          `INSERT INTO review_helpful_votes (id, review_id, user_id, created_at)
           VALUES (?, ?, ?, NOW())`,
          [crypto.randomUUID(), reviewId, userId]
        );
      } catch (err: unknown) {
        const dbErr = err as { code?: string };
        if (dbErr?.code !== "ER_DUP_ENTRY") {
          throw err;
        }
      }
    } else {
      await conn.execute(
        "DELETE FROM review_helpful_votes WHERE review_id = ? AND user_id = ?",
        [reviewId, userId]
      );
    }

    const [countRows] = await conn.execute(
      "SELECT COUNT(*) AS cnt FROM review_helpful_votes WHERE review_id = ?",
      [reviewId]
    );
    const helpfulCount = Number((countRows as Array<{ cnt: number }>)[0]?.cnt || 0);

    await conn.execute("UPDATE reviews SET helpful_count = ? WHERE id = ?", [
      helpfulCount,
      reviewId,
    ]);

    return { helpfulCount, voted: mode === "add" };
  });
}

export async function reportReview(params: {
  reviewId: string;
  userId: string;
  reason: ReviewReportReason;
  details?: string;
}): Promise<{ reported: boolean; reportCount: number }> {
  await assertCustomerReviewSchema();

  const rl = await checkRateLimit(`review_report:${params.userId}`, 15, 3600);
  if (!rl.allowed) {
    throw new CustomerReviewError("Too many reports submitted. Please try again later.", 429);
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT id, user_id, status FROM reviews
       WHERE id = ? AND deleted_at IS NULL
       LIMIT 1 FOR UPDATE`,
      [params.reviewId]
    );
    const list = rows as Array<{ id: string; user_id: string | null; status: string }>;
    if (!list || list.length === 0 || !isPublishedReviewStatus(list[0].status)) {
      throw new CustomerReviewError("Review not found.", 404);
    }

    if (list[0].user_id === params.userId) {
      throw new CustomerReviewError("You cannot report your own review.", 400);
    }

    try {
      await conn.execute(
        `INSERT INTO review_reports (id, review_id, reporter_user_id, reason, details, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'open', NOW())`,
        [
          crypto.randomUUID(),
          params.reviewId,
          params.userId,
          params.reason,
          params.details?.trim() || null,
        ]
      );
    } catch (err: unknown) {
      const dbErr = err as { code?: string };
      if (dbErr?.code === "ER_DUP_ENTRY") {
        throw new CustomerReviewError("You have already reported this review.", 409);
      }
      throw err;
    }

    const [countRows] = await conn.execute(
      "SELECT COUNT(*) AS cnt FROM review_reports WHERE review_id = ? AND status = 'open'",
      [params.reviewId]
    );
    const reportCount = Number((countRows as Array<{ cnt: number }>)[0]?.cnt || 0);

    await conn.execute("UPDATE reviews SET report_count = ? WHERE id = ?", [
      reportCount,
      params.reviewId,
    ]);

    return { reported: true, reportCount };
  });
}

// ---------------------------------------------------------------------------
// Private Image Serving Gate
// ---------------------------------------------------------------------------

export async function getReviewImageForServing(
  imageId: string,
  variant: "main" | "thumb",
  viewer: { id: string; role: "customer" | "admin" } | null
): Promise<
  | { allowed: true; isPublic: boolean; mimeType: string; buffer: Buffer }
  | { allowed: false; statusCode: 401 | 403 | 404 }
> {
  const caps = await getSchemaCapabilities();
  if (!caps.hasReviewImagesTable) {
    return { allowed: false, statusCode: 404 };
  }

  const cleanId = (imageId || "").trim();
  if (!cleanId || cleanId.length > 64) {
    return { allowed: false, statusCode: 404 };
  }

  const rows = await query<
    Array<{
      storage_key: string;
      thumb_storage_key: string | null;
      mime_type: string;
      moderation_status: string;
      is_pending_revision: number;
      img_deleted_at: Date | null;
      review_status: string;
      review_user_id: string | null;
      review_deleted_at: Date | null;
    }>
  >(
    `SELECT
       ri.storage_key,
       ri.thumb_storage_key,
       ri.mime_type,
       ri.moderation_status,
       ri.is_pending_revision,
       ri.deleted_at AS img_deleted_at,
       r.status AS review_status,
       r.user_id AS review_user_id,
       r.deleted_at AS review_deleted_at
     FROM review_images ri
     INNER JOIN reviews r ON r.id = ri.review_id
     WHERE ri.id = ?
     LIMIT 1`,
    [cleanId]
  );

  if (!rows || rows.length === 0) {
    return { allowed: false, statusCode: 404 };
  }

  const row = rows[0];
  if (row.img_deleted_at || row.review_deleted_at) {
    return { allowed: false, statusCode: 404 };
  }

  const isPublic =
    isPublishedReviewStatus(row.review_status) &&
    row.moderation_status === "published" &&
    Number(row.is_pending_revision) === 0;

  if (!isPublic) {
    if (!viewer) return { allowed: false, statusCode: 401 };
    if (viewer.role !== "admin" && viewer.id !== row.review_user_id) {
      return { allowed: false, statusCode: 403 };
    }
  }

  const chosenKey = variant === "thumb" && row.thumb_storage_key ? row.thumb_storage_key : row.storage_key;
  const buffer = await readReviewImageFromPrivateStorage(chosenKey);
  if (!buffer) {
    return { allowed: false, statusCode: 404 };
  }

  return {
    allowed: true,
    isPublic,
    mimeType: row.mime_type,
    buffer,
  };
}

// ---------------------------------------------------------------------------
// Admin Moderation, Reporting, Replies, Stats & Pagination
// ---------------------------------------------------------------------------

export async function getAdminReviewDashboardStats(): Promise<AdminReviewDashboardStats> {
  const caps = await getSchemaCapabilities();
  const hasLifecycle = caps.reviewsHasCustomerLifecycleCols;
  const hasImages = caps.hasReviewImagesTable && hasLifecycle;
  const deletedFilter = hasLifecycle ? "WHERE r.deleted_at IS NULL" : "";

  const sql = `
    SELECT
      COUNT(*) AS total_reviews,
      SUM(CASE WHEN r.status IN ('published', 'approved') THEN 1 ELSE 0 END) AS published_reviews,
      SUM(CASE WHEN r.status = 'pending' THEN 1 ELSE 0 END) AS pending_reviews,
      SUM(CASE WHEN r.status = 'rejected' THEN 1 ELSE 0 END) AS rejected_reviews,
      SUM(CASE WHEN r.status = 'hidden' THEN 1 ELSE 0 END) AS hidden_reviews,
      SUM(CASE WHEN r.status = 'flagged' THEN 1 ELSE 0 END) AS flagged_reviews,
      ${hasLifecycle ? "SUM(CASE WHEN r.report_count > 0 THEN 1 ELSE 0 END)" : "0"} AS reported_reviews,
      ${hasLifecycle ? "SUM(CASE WHEN r.has_pending_edit = 1 THEN 1 ELSE 0 END)" : "0"} AS pending_edits,
      AVG(CASE WHEN r.status IN ('published', 'approved') THEN r.rating ELSE NULL END) AS avg_published_rating,
      ${
        hasImages
          ? "SUM(CASE WHEN EXISTS (SELECT 1 FROM review_images ri WHERE ri.review_id = r.id AND ri.deleted_at IS NULL) THEN 1 ELSE 0 END)"
          : "0"
      } AS reviews_with_photos
    FROM reviews r
    ${deletedFilter}
  `;

  const rows = await query<Array<Record<string, number | string | null>>>(sql);
  const r = rows?.[0] || {};
  const published = Number(r.published_reviews || 0);
  const avgRaw = r.avg_published_rating !== null && r.avg_published_rating !== undefined
    ? Number(r.avg_published_rating)
    : 0;

  return {
    totalReviews: Number(r.total_reviews || 0),
    publishedReviews: published,
    pendingReviews: Number(r.pending_reviews || 0),
    rejectedReviews: Number(r.rejected_reviews || 0),
    hiddenReviews: Number(r.hidden_reviews || 0),
    flaggedReviews: Number(r.flagged_reviews || 0),
    reportedReviews: Number(r.reported_reviews || 0),
    reviewsWithPhotos: Number(r.reviews_with_photos || 0),
    pendingEdits: Number(r.pending_edits || 0),
    averagePublishedRating: published > 0 ? Math.round(avgRaw * 10) / 10 : 0,
  };
}

export async function listAdminCustomerReviews(
  filters?: AdminReviewQueryFilters
): Promise<{
  reviews: AdminCustomerReviewSummary[];
  stats: AdminReviewDashboardStats;
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}> {
  const caps = await getSchemaCapabilities();
  const hasLifecycle = caps.reviewsHasCustomerLifecycleCols;
  const hasImages = caps.hasReviewImagesTable && hasLifecycle;
  const hasReports = caps.hasReviewReportsTable && hasLifecycle;
  const hasReplies = caps.hasReviewRepliesTable && hasLifecycle;
  const hasHomepageCols =
    caps.reviewsHasShowOnHomepage &&
    caps.reviewsHasHomepageSortOrder &&
    caps.reviewsHasCustomerAvatarUrl;

  const page = Math.max(1, Math.floor(Number(filters?.page || 1)));
  const pageSize = Math.max(1, Math.min(100, Math.floor(Number(filters?.pageSize || 50))));
  const offset = (page - 1) * pageSize;

  const where: string[] = [];
  const params: unknown[] = [];

  if (hasLifecycle) {
    where.push("r.deleted_at IS NULL");
  }

  if (filters?.status && filters.status !== "ALL") {
    if (filters.status === "published") {
      where.push("r.status IN ('published', 'approved')");
    } else {
      where.push("r.status = ?");
      params.push(filters.status);
    }
  }

  if (filters?.rating && Number.isInteger(filters.rating) && filters.rating >= 1 && filters.rating <= 5) {
    where.push("r.rating = ?");
    params.push(filters.rating);
  }

  if (filters?.homepageOnly && hasHomepageCols) {
    where.push("r.show_on_homepage = 1");
  }

  if (filters?.reportedOnly && hasLifecycle) {
    where.push("r.report_count > 0");
  }

  if (filters?.pendingEditsOnly && hasLifecycle) {
    where.push("r.has_pending_edit = 1");
  }

  if (filters?.withPhotosOnly && hasImages) {
    where.push(
      "EXISTS (SELECT 1 FROM review_images ri WHERE ri.review_id = r.id AND ri.deleted_at IS NULL)"
    );
  }

  if (filters?.product && filters.product.trim()) {
    const pTerm = `%${filters.product.trim().toLowerCase()}%`;
    where.push("(LOWER(COALESCE(p.name, '')) LIKE ? OR LOWER(COALESCE(p.slug, '')) LIKE ? OR r.product_id = ?)");
    params.push(pTerm, pTerm, filters.product.trim());
  }

  if (filters?.customer && filters.customer.trim()) {
    const cTerm = `%${filters.customer.trim().toLowerCase()}%`;
    where.push("(LOWER(r.customer_name) LIKE ? OR LOWER(r.customer_email) LIKE ?)");
    params.push(cTerm, cTerm);
  }

  if (filters?.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateFrom)) {
    where.push("r.created_at >= ?");
    params.push(`${filters.dateFrom} 00:00:00`);
  }

  if (filters?.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateTo)) {
    where.push("r.created_at <= ?");
    params.push(`${filters.dateTo} 23:59:59`);
  }

  if (filters?.search && filters.search.trim()) {
    const term = `%${filters.search.trim().toLowerCase()}%`;
    where.push(
      "(LOWER(r.customer_name) LIKE ? OR LOWER(r.customer_email) LIKE ? OR LOWER(r.title) LIKE ? OR LOWER(r.comment) LIKE ? OR LOWER(COALESCE(p.name, '')) LIKE ?)"
    );
    params.push(term, term, term, term, term);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [countRows, stats] = await Promise.all([
    query<Array<{ total: number | string }>>(
      `SELECT COUNT(*) AS total
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       ${whereSql}`,
      params
    ),
    getAdminReviewDashboardStats(),
  ]);

  const total = Number(countRows?.[0]?.total || 0);
  const totalPages = Math.ceil(total / pageSize);

  const extraCols = `
    ${hasHomepageCols ? "r.customer_avatar_url, r.show_on_homepage, r.homepage_sort_order," : "NULL AS customer_avatar_url, 0 AS show_on_homepage, 0 AS homepage_sort_order,"}
    ${hasLifecycle ? "r.order_item_id, r.variant_label, r.moderation_reason, r.helpful_count, r.report_count, r.has_pending_edit, r.pending_edit_json, r.edited_at, r.moderated_at," : "NULL AS order_item_id, NULL AS variant_label, NULL AS moderation_reason, 0 AS helpful_count, 0 AS report_count, 0 AS has_pending_edit, NULL AS pending_edit_json, NULL AS edited_at, NULL AS moderated_at,"}
    ${hasImages ? "(SELECT COUNT(*) FROM review_images ri WHERE ri.review_id = r.id AND ri.deleted_at IS NULL)" : "0"} AS image_count,
    ${hasReports ? "(SELECT COUNT(*) FROM review_reports rr WHERE rr.review_id = r.id AND rr.status = 'open')" : "0"} AS open_report_count,
    ${hasReplies ? "EXISTS (SELECT 1 FROM review_replies rp WHERE rp.review_id = r.id)" : "0"} AS has_reply
  `;

  const rows =
    total === 0
      ? []
      : await query<Array<Record<string, unknown>>>(
          `SELECT
             r.id,
             r.product_id,
             p.id AS joined_product_id,
             p.slug AS product_slug,
             p.name AS product_name,
             p.is_active AS product_is_active,
             (SELECT pi.storage_path FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.created_at ASC LIMIT 1) AS product_image,
             r.user_id,
             u.id AS joined_customer_id,
             r.customer_name,
             r.customer_email,
             r.rating,
             r.title,
             r.comment,
             r.status,
             r.verified_purchase,
             r.admin_note,
             r.created_at,
             r.updated_at,
             ${extraCols}
           FROM reviews r
           LEFT JOIN products p ON p.id = r.product_id
           LEFT JOIN profiles u ON u.id = r.user_id
           ${whereSql}
           ORDER BY r.created_at DESC, r.id DESC
           LIMIT ? OFFSET ?`,
          [...params, pageSize, offset]
        );

  const reviews: AdminCustomerReviewSummary[] = (rows || []).map(mapAdminSummaryRow);

  return {
    reviews,
    stats,
    pagination: { page, pageSize, total, totalPages },
  };
}

function mapAdminSummaryRow(row: Record<string, unknown>): AdminCustomerReviewSummary {
  const productExists = Boolean(row.joined_product_id);
  const productIsActive = Boolean(productExists && Number(row.product_is_active) === 1);
  const productSlug = row.product_slug ? String(row.product_slug).trim() : null;
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productSlug,
    productName: row.product_name ? String(row.product_name) : "Unavailable Product",
    productImage: row.product_image
      ? normalizeImageUrl(String(row.product_image), "") || null
      : null,
    productExists,
    productIsActive,
    productAvailable: Boolean(productIsActive && productSlug),
    customerId: row.user_id ? String(row.user_id) : "",
    customerExists: Boolean(row.joined_customer_id),
    customerName: row.customer_name ? String(row.customer_name) : "Customer",
    customerEmail: row.customer_email ? String(row.customer_email) : "",
    customerAvatarUrl: row.customer_avatar_url
      ? normalizeImageUrl(String(row.customer_avatar_url), "") || null
      : null,
    orderItemId: row.order_item_id ? String(row.order_item_id) : null,
    variantLabel: row.variant_label ? String(row.variant_label) : null,
    rating: Number(row.rating || 5),
    title: String(row.title || ""),
    comment: String(row.comment || ""),
    status: String(row.status) as CustomerReviewStatus,
    verifiedPurchase: Boolean(row.verified_purchase),
    showOnHomepage: Boolean(row.show_on_homepage),
    homepageSortOrder: Number(row.homepage_sort_order ?? 0),
    adminNote: row.admin_note ? String(row.admin_note) : null,
    moderationReason: row.moderation_reason ? String(row.moderation_reason) : null,
    helpfulCount: Math.max(0, Number(row.helpful_count || 0)),
    reportCount: Math.max(0, Number(row.report_count || 0)),
    openReportCount: Math.max(0, Number(row.open_report_count || 0)),
    imageCount: Math.max(0, Number(row.image_count || 0)),
    hasReply: Boolean(row.has_reply),
    hasPendingEdit: Boolean(row.has_pending_edit),
    pendingEdit: parsePendingEditJson(row.pending_edit_json),
    createdAt: toIso(row.created_at as Date | string),
    updatedAt: toIso(row.updated_at as Date | string),
    editedAt: toIsoNullable(row.edited_at as Date | string | null),
    moderatedAt: toIsoNullable(row.moderated_at as Date | string | null),
  };
}

export async function getAdminCustomerReviewDetail(
  reviewId: string
): Promise<AdminCustomerReviewDetail | null> {
  const cleanId = (reviewId || "").trim();
  if (!cleanId) return null;

  const caps = await getSchemaCapabilities();
  const hasLifecycle = caps.reviewsHasCustomerLifecycleCols;
  const hasImages = caps.hasReviewImagesTable && hasLifecycle;
  const hasReports = caps.hasReviewReportsTable && hasLifecycle;
  const hasReplies = caps.hasReviewRepliesTable && hasLifecycle;
  const hasLogs = caps.hasReviewModerationLogsTable;
  const hasHomepageCols =
    caps.reviewsHasShowOnHomepage &&
    caps.reviewsHasHomepageSortOrder &&
    caps.reviewsHasCustomerAvatarUrl;

  const deletedFilter = hasLifecycle ? "AND r.deleted_at IS NULL" : "";
  const extraCols = `
    ${hasHomepageCols ? "r.customer_avatar_url, r.show_on_homepage, r.homepage_sort_order," : "NULL AS customer_avatar_url, 0 AS show_on_homepage, 0 AS homepage_sort_order,"}
    ${hasLifecycle ? "r.order_item_id, r.variant_label, r.moderation_reason, r.helpful_count, r.report_count, r.has_pending_edit, r.pending_edit_json, r.edited_at, r.moderated_at," : "NULL AS order_item_id, NULL AS variant_label, NULL AS moderation_reason, 0 AS helpful_count, 0 AS report_count, 0 AS has_pending_edit, NULL AS pending_edit_json, NULL AS edited_at, NULL AS moderated_at,"}
    ${hasImages ? "(SELECT COUNT(*) FROM review_images ri WHERE ri.review_id = r.id AND ri.deleted_at IS NULL)" : "0"} AS image_count,
    ${hasReports ? "(SELECT COUNT(*) FROM review_reports rr WHERE rr.review_id = r.id AND rr.status = 'open')" : "0"} AS open_report_count,
    ${hasReplies ? "EXISTS (SELECT 1 FROM review_replies rp WHERE rp.review_id = r.id)" : "0"} AS has_reply
  `;

  const rows = await query<Array<Record<string, unknown>>>(
    `SELECT
       r.id, r.product_id,
       p.id AS joined_product_id, p.slug AS product_slug, p.name AS product_name, p.is_active AS product_is_active,
       (SELECT pi.storage_path FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.created_at ASC LIMIT 1) AS product_image,
       r.user_id, u.id AS joined_customer_id, r.customer_name, r.customer_email,
       r.rating, r.title, r.comment, r.status, r.verified_purchase, r.admin_note,
       r.created_at, r.updated_at,
       ${extraCols}
     FROM reviews r
     LEFT JOIN products p ON p.id = r.product_id
     LEFT JOIN profiles u ON u.id = r.user_id
     WHERE r.id = ? ${deletedFilter}
     LIMIT 1`,
    [cleanId]
  );

  if (!rows || rows.length === 0) return null;
  const base = mapAdminSummaryRow(rows[0]);

  const [imgRows, repRows, replyRows, logRows] = await Promise.all([
    hasImages
      ? query<Array<Record<string, unknown>>>(
          `SELECT id, width, height, size_bytes, alt_text, moderation_status, is_pending_revision
           FROM review_images
           WHERE review_id = ? AND deleted_at IS NULL
           ORDER BY is_pending_revision ASC, sort_order ASC, created_at ASC`,
          [cleanId]
        )
      : Promise.resolve([]),
    hasReports
      ? query<Array<Record<string, unknown>>>(
          `SELECT rr.id, rr.reason, rr.details, rr.status, rr.created_at, u.full_name AS reporter_name
           FROM review_reports rr
           LEFT JOIN profiles u ON u.id = rr.reporter_user_id
           WHERE rr.review_id = ?
           ORDER BY rr.created_at DESC`,
          [cleanId]
        )
      : Promise.resolve([]),
    hasReplies
      ? query<Array<Record<string, unknown>>>(
          `SELECT rp.body, rp.created_at, rp.updated_at, u.full_name AS admin_name
           FROM review_replies rp
           LEFT JOIN profiles u ON u.id = rp.admin_id
           WHERE rp.review_id = ?
           LIMIT 1`,
          [cleanId]
        )
      : Promise.resolve([]),
    hasLogs
      ? query<Array<Record<string, unknown>>>(
          `SELECT l.id, l.action, l.previous_status, l.next_status, l.reason, l.created_at, u.full_name AS actor_name
           FROM review_moderation_logs l
           LEFT JOIN profiles u ON u.id = l.actor_id
           WHERE l.review_id = ?
           ORDER BY l.created_at DESC
           LIMIT 50`,
          [cleanId]
        )
      : Promise.resolve([]),
  ]);

  return {
    ...base,
    images: (imgRows || []).map((img) => {
      const id = String(img.id);
      const urls = buildImageUrls(id);
      return {
        id,
        url: urls.url,
        thumbUrl: urls.thumbUrl,
        width: Number(img.width || 0),
        height: Number(img.height || 0),
        sizeBytes: Number(img.size_bytes || 0),
        altText: img.alt_text ? String(img.alt_text) : "Customer review photo",
        moderationStatus: String(img.moderation_status) as "pending" | "published" | "rejected",
        isPendingRevision: Boolean(img.is_pending_revision),
      };
    }),
    reports: (repRows || []).map((rep) => ({
      id: String(rep.id),
      reporterName: rep.reporter_name ? formatPrivacyDisplayName(String(rep.reporter_name)) : "Customer",
      reason: String(rep.reason) as ReviewReportReason,
      details: rep.details ? String(rep.details) : null,
      status: String(rep.status) as "open" | "reviewed" | "dismissed",
      createdAt: toIso(rep.created_at as Date | string),
    })),
    reply:
      replyRows && replyRows.length > 0
        ? {
            body: String(replyRows[0].body),
            createdAt: toIso(replyRows[0].created_at as Date | string),
            updatedAt: toIso(replyRows[0].updated_at as Date | string),
            adminName: replyRows[0].admin_name ? String(replyRows[0].admin_name) : "Dearr Team",
          }
        : null,
    moderationLogs: (logRows || []).map((log) => ({
      id: String(log.id),
      actorName: log.actor_name ? String(log.actor_name) : null,
      action: String(log.action),
      previousStatus: log.previous_status ? String(log.previous_status) : null,
      nextStatus: log.next_status ? String(log.next_status) : null,
      reason: log.reason ? String(log.reason) : null,
      createdAt: toIso(log.created_at as Date | string),
    })),
  };
}

export async function moderateAdminReview(
  reviewId: string,
  adminId: string,
  input: {
    action?: ReviewModerationAction;
    status?: CustomerReviewStatus;
    reason?: string;
    adminNote?: string;
    showOnHomepage?: boolean;
    homepageSortOrder?: number;
    customerAvatarUrl?: string | null;
  }
): Promise<{ review: AdminCustomerReviewDetail; productSlug: string | null }> {
  const cleanId = (reviewId || "").trim();
  if (!cleanId) throw new CustomerReviewError("Invalid review ID.", 400);

  const caps = await getSchemaCapabilities();
  const hasLifecycle = caps.reviewsHasCustomerLifecycleCols;
  const filesToDeleteAfterCommit: Array<{ storageKey: string; thumbStorageKey: string | null }> = [];
  let productSlug: string | null = null;

  await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT r.*, p.slug AS product_slug
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       WHERE r.id = ? ${hasLifecycle ? "AND r.deleted_at IS NULL" : ""}
       LIMIT 1 FOR UPDATE`,
      [cleanId]
    );
    const list = rows as Array<Record<string, unknown>>;
    if (!list || list.length === 0) {
      throw new CustomerReviewError("Review not found.", 404);
    }

    const existing = list[0];
    const previousStatus = String(existing.status);
    productSlug = existing.product_slug ? String(existing.product_slug) : null;

    if (input.action) {
      if (!hasLifecycle) {
        throw new CustomerReviewError(
          "Customer reviews database migration (018) is required for moderation actions.",
          503
        );
      }

      const reasonClean = input.reason?.trim() || null;

      switch (input.action) {
        case "approve": {
          await conn.execute(
            `UPDATE reviews
             SET status = 'published',
                 moderation_reason = NULL,
                 moderated_by = ?,
                 moderated_at = NOW(),
                 updated_at = NOW()
             WHERE id = ?`,
            [adminId, cleanId]
          );
          if (caps.hasReviewImagesTable) {
            await conn.execute(
              `UPDATE review_images
               SET moderation_status = 'published'
               WHERE review_id = ? AND is_pending_revision = 0 AND deleted_at IS NULL`,
              [cleanId]
            );
          }
          await writeAuditAndModerationLog(conn, {
            reviewId: cleanId,
            actorId: adminId,
            action: "approve",
            previousStatus,
            nextStatus: "published",
            reason: reasonClean,
          });
          break;
        }
        case "reject": {
          if (!reasonClean || reasonClean.length < 3) {
            throw new CustomerReviewError(
              "Please provide a clear moderation reason when rejecting a review.",
              400
            );
          }
          await conn.execute(
            `UPDATE reviews
             SET status = 'rejected',
                 moderation_reason = ?,
                 show_on_homepage = 0,
                 moderated_by = ?,
                 moderated_at = NOW(),
                 updated_at = NOW()
             WHERE id = ?`,
            [reasonClean, adminId, cleanId]
          );
          if (caps.hasReviewImagesTable) {
            await conn.execute(
              `UPDATE review_images
               SET moderation_status = 'rejected'
               WHERE review_id = ? AND moderation_status = 'pending' AND is_pending_revision = 0 AND deleted_at IS NULL`,
              [cleanId]
            );
          }
          await writeAuditAndModerationLog(conn, {
            reviewId: cleanId,
            actorId: adminId,
            action: "reject",
            previousStatus,
            nextStatus: "rejected",
            reason: reasonClean,
          });
          break;
        }
        case "hide": {
          await conn.execute(
            `UPDATE reviews
             SET status = 'hidden',
                 moderation_reason = COALESCE(?, moderation_reason),
                 show_on_homepage = 0,
                 moderated_by = ?,
                 moderated_at = NOW(),
                 updated_at = NOW()
             WHERE id = ?`,
            [reasonClean, adminId, cleanId]
          );
          await writeAuditAndModerationLog(conn, {
            reviewId: cleanId,
            actorId: adminId,
            action: "hide",
            previousStatus,
            nextStatus: "hidden",
            reason: reasonClean,
          });
          break;
        }
        case "restore": {
          await conn.execute(
            `UPDATE reviews
             SET status = 'published',
                 moderation_reason = NULL,
                 moderated_by = ?,
                 moderated_at = NOW(),
                 updated_at = NOW()
             WHERE id = ?`,
            [adminId, cleanId]
          );
          if (caps.hasReviewImagesTable) {
            await conn.execute(
              `UPDATE review_images
               SET moderation_status = 'published'
               WHERE review_id = ? AND is_pending_revision = 0 AND deleted_at IS NULL`,
              [cleanId]
            );
          }
          await writeAuditAndModerationLog(conn, {
            reviewId: cleanId,
            actorId: adminId,
            action: "restore",
            previousStatus,
            nextStatus: "published",
            reason: reasonClean,
          });
          break;
        }
        case "approve_edit": {
          const pending = parsePendingEditJson(existing.pending_edit_json);
          if (!pending) {
            throw new CustomerReviewError("There is no pending edit to approve.", 400);
          }
          await conn.execute(
            `UPDATE reviews
             SET rating = ?,
                 title = ?,
                 comment = ?,
                 status = 'published',
                 moderation_reason = NULL,
                 has_pending_edit = 0,
                 pending_edit_json = NULL,
                 moderated_by = ?,
                 moderated_at = NOW(),
                 updated_at = NOW()
             WHERE id = ?`,
            [pending.rating, pending.title, pending.description, adminId, cleanId]
          );

          if (caps.hasReviewImagesTable) {
            if (pending.removeImageIds && pending.removeImageIds.length > 0) {
              const ph = pending.removeImageIds.map(() => "?").join(", ");
              const [delRows] = await conn.execute(
                `SELECT id, storage_key, thumb_storage_key
                 FROM review_images
                 WHERE review_id = ? AND id IN (${ph}) AND deleted_at IS NULL`,
                [cleanId, ...pending.removeImageIds]
              );
              for (const d of delRows as Array<{ id: string; storage_key: string; thumb_storage_key: string | null }>) {
                filesToDeleteAfterCommit.push({
                  storageKey: d.storage_key,
                  thumbStorageKey: d.thumb_storage_key,
                });
              }
              await conn.execute(
                `UPDATE review_images SET deleted_at = NOW() WHERE review_id = ? AND id IN (${ph})`,
                [cleanId, ...pending.removeImageIds]
              );
            }
            await conn.execute(
              `UPDATE review_images
               SET moderation_status = 'published',
                   is_pending_revision = 0
               WHERE review_id = ? AND deleted_at IS NULL`,
              [cleanId]
            );
          }

          await writeAuditAndModerationLog(conn, {
            reviewId: cleanId,
            actorId: adminId,
            action: "approve_edit",
            previousStatus,
            nextStatus: "published",
            reason: reasonClean,
          });
          break;
        }
        case "reject_edit": {
          if (!reasonClean || reasonClean.length < 3) {
            throw new CustomerReviewError(
              "Please provide a moderation reason when rejecting a pending edit.",
              400
            );
          }
          if (caps.hasReviewImagesTable) {
            const [revImgRows] = await conn.execute(
              `SELECT id, storage_key, thumb_storage_key
               FROM review_images
               WHERE review_id = ? AND is_pending_revision = 1 AND deleted_at IS NULL`,
              [cleanId]
            );
            for (const d of revImgRows as Array<{ id: string; storage_key: string; thumb_storage_key: string | null }>) {
              filesToDeleteAfterCommit.push({
                storageKey: d.storage_key,
                thumbStorageKey: d.thumb_storage_key,
              });
            }
            await conn.execute(
              `UPDATE review_images SET deleted_at = NOW(), moderation_status = 'rejected'
               WHERE review_id = ? AND is_pending_revision = 1 AND deleted_at IS NULL`,
              [cleanId]
            );
          }

          await conn.execute(
            `UPDATE reviews
             SET has_pending_edit = 0,
                 pending_edit_json = NULL,
                 moderation_reason = ?,
                 moderated_by = ?,
                 moderated_at = NOW(),
                 updated_at = NOW()
             WHERE id = ?`,
            [reasonClean, adminId, cleanId]
          );

          await writeAuditAndModerationLog(conn, {
            reviewId: cleanId,
            actorId: adminId,
            action: "reject_edit",
            previousStatus,
            nextStatus: previousStatus,
            reason: reasonClean,
          });
          break;
        }
        case "resolve_reports":
        case "dismiss_reports": {
          const nextReportStatus = input.action === "resolve_reports" ? "reviewed" : "dismissed";
          if (caps.hasReviewReportsTable) {
            await conn.execute(
              `UPDATE review_reports
               SET status = ?, resolved_by = ?, resolved_at = NOW()
               WHERE review_id = ? AND status = 'open'`,
              [nextReportStatus, adminId, cleanId]
            );
          }
          await conn.execute("UPDATE reviews SET report_count = 0, updated_at = NOW() WHERE id = ?", [
            cleanId,
          ]);
          await writeAuditAndModerationLog(conn, {
            reviewId: cleanId,
            actorId: adminId,
            action: input.action,
            previousStatus,
            nextStatus: previousStatus,
            reason: reasonClean,
          });
          break;
        }
      }
    }

    // Legacy PATCH field updates (e.g., adminNote, showOnHomepage, homepageSortOrder, customerAvatarUrl, status)
    const setClauses: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const setParams: any[] = [];

    if (input.status !== undefined && !input.action) {
      setClauses.push("status = ?");
      setParams.push(input.status);
      if (hasLifecycle) {
        setClauses.push("moderated_by = ?", "moderated_at = NOW()");
        setParams.push(adminId);
        if (input.status === "published" || input.status === "approved") {
          setClauses.push("moderation_reason = NULL");
          if (caps.hasReviewImagesTable) {
            await conn.execute(
              `UPDATE review_images
               SET moderation_status = 'published'
               WHERE review_id = ? AND is_pending_revision = 0 AND deleted_at IS NULL`,
              [cleanId]
            );
          }
        }
      }
    }

    if (input.adminNote !== undefined) {
      setClauses.push("admin_note = ?");
      setParams.push(input.adminNote.trim() || null);
    }

    if (input.showOnHomepage !== undefined && caps.reviewsHasShowOnHomepage) {
      setClauses.push("show_on_homepage = ?");
      setParams.push(input.showOnHomepage ? 1 : 0);
    }

    if (input.homepageSortOrder !== undefined && caps.reviewsHasHomepageSortOrder) {
      setClauses.push("homepage_sort_order = ?");
      setParams.push(input.homepageSortOrder);
    }

    if (input.customerAvatarUrl !== undefined && caps.reviewsHasCustomerAvatarUrl) {
      const avatar = input.customerAvatarUrl?.trim() || null;
      if (avatar && !avatar.startsWith("/") && !/^https?:\/\//i.test(avatar)) {
        throw new CustomerReviewError("Customer avatar URL must be a site path or http(s) URL.", 400);
      }
      setClauses.push("customer_avatar_url = ?");
      setParams.push(avatar ? normalizeImageUrl(avatar, "") : null);
    }

    if (setClauses.length > 0) {
      setParams.push(cleanId);
      await conn.execute(
        `UPDATE reviews SET ${setClauses.join(", ")}, updated_at = NOW() WHERE id = ?`,
        setParams
      );
      if (input.status !== undefined && !input.action) {
        await writeAuditAndModerationLog(conn, {
          reviewId: cleanId,
          actorId: adminId,
          action: `status_${input.status}`,
          previousStatus,
          nextStatus: input.status,
          reason: input.reason?.trim() || input.adminNote?.trim() || null,
        });
      }
    }
  });

  await Promise.all(
    filesToDeleteAfterCommit.map((f) =>
      deleteReviewImageFromPrivateStorage(f.storageKey, f.thumbStorageKey)
    )
  );

  const detail = await getAdminCustomerReviewDetail(cleanId);
  if (!detail) {
    throw new CustomerReviewError("Review not found.", 404);
  }
  return { review: detail, productSlug };
}

export async function upsertAdminReviewReply(
  reviewId: string,
  adminId: string,
  body: string
): Promise<{ reply: PublicReviewReply & { adminName: string | null }; productSlug: string | null }> {
  await assertCustomerReviewSchema();
  const caps = await getSchemaCapabilities();
  if (!caps.hasReviewRepliesTable) {
    throw new CustomerReviewError("review_replies table is not available.", 503);
  }

  let productSlug: string | null = null;
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT r.id, r.status, p.slug AS product_slug
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       WHERE r.id = ? AND r.deleted_at IS NULL
       LIMIT 1 FOR UPDATE`,
      [reviewId]
    );
    const list = rows as Array<{ id: string; status: string; product_slug: string | null }>;
    if (!list || list.length === 0) {
      throw new CustomerReviewError("Review not found.", 404);
    }
    productSlug = list[0].product_slug || null;

    await conn.execute(
      `INSERT INTO review_replies (id, review_id, admin_id, body, created_at, updated_at)
       VALUES (?, ?, ?, ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE
         admin_id = VALUES(admin_id),
         body = VALUES(body),
         updated_at = NOW()`,
      [crypto.randomUUID(), reviewId, adminId, body.trim()]
    );

    await writeAuditAndModerationLog(conn, {
      reviewId,
      actorId: adminId,
      action: "reply_saved",
      previousStatus: list[0].status,
      nextStatus: list[0].status,
    });
  });

  const rows = await query<
    Array<{ body: string; created_at: Date | string; updated_at: Date | string; admin_name: string | null }>
  >(
    `SELECT rp.body, rp.created_at, rp.updated_at, u.full_name AS admin_name
     FROM review_replies rp
     LEFT JOIN profiles u ON u.id = rp.admin_id
     WHERE rp.review_id = ?
     LIMIT 1`,
    [reviewId]
  );

  return {
    reply: {
      body: rows[0].body,
      createdAt: toIso(rows[0].created_at),
      updatedAt: toIso(rows[0].updated_at),
      adminName: rows[0].admin_name || "Dearr Team",
    },
    productSlug,
  };
}

export async function deleteAdminReviewReply(
  reviewId: string,
  adminId: string
): Promise<{ deleted: boolean; productSlug: string | null }> {
  await assertCustomerReviewSchema();
  const caps = await getSchemaCapabilities();
  if (!caps.hasReviewRepliesTable) {
    throw new CustomerReviewError("review_replies table is not available.", 503);
  }

  let productSlug: string | null = null;
  let deleted = false;
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT r.id, r.status, p.slug AS product_slug
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       WHERE r.id = ? AND r.deleted_at IS NULL
       LIMIT 1 FOR UPDATE`,
      [reviewId]
    );
    const list = rows as Array<{ id: string; status: string; product_slug: string | null }>;
    if (!list || list.length === 0) {
      throw new CustomerReviewError("Review not found.", 404);
    }
    productSlug = list[0].product_slug || null;

    const [res] = await conn.execute("DELETE FROM review_replies WHERE review_id = ?", [reviewId]);
    deleted = (res as { affectedRows?: number }).affectedRows ? true : false;

    if (deleted) {
      await writeAuditAndModerationLog(conn, {
        reviewId,
        actorId: adminId,
        action: "reply_deleted",
        previousStatus: list[0].status,
        nextStatus: list[0].status,
      });
    }
  });

  return { deleted, productSlug };
}
