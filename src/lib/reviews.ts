import { z } from "zod";

export const REVIEW_MIN_RATING = 1;
export const REVIEW_MAX_RATING = 5;
export const REVIEW_MAX_TITLE_LENGTH = 100;
export const REVIEW_MIN_DESCRIPTION_LENGTH = 10;
export const REVIEW_MAX_DESCRIPTION_LENGTH = 2000;
export const REVIEW_MAX_IMAGES = 5;
export const REVIEW_MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const REVIEW_MAX_IMAGE_DIMENSION = 6000;
export const REVIEW_MAX_IMAGE_PIXELS = 20_000_000; // 20 MP
export const REVIEW_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const REVIEW_PAGE_SIZE_DEFAULT = 5;
export const REVIEW_PAGE_SIZE_MAX = 25;
export const REVIEW_GALLERY_DEFAULT_LIMIT = 24;

export const RATING_FEEDBACK_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very Good",
  5: "Excellent",
};

export const REVIEW_STATUS_VALUES = [
  "pending",
  "approved",
  "published",
  "rejected",
  "flagged",
  "hidden",
] as const;

export type CustomerReviewStatus = (typeof REVIEW_STATUS_VALUES)[number];

export const REVIEW_SORT_OPTIONS = [
  "recent",
  "helpful",
  "highest",
  "lowest",
] as const;

export type ReviewSortOption = (typeof REVIEW_SORT_OPTIONS)[number];

export const REVIEW_REPORT_REASONS = [
  "spam",
  "offensive",
  "fake",
  "irrelevant",
  "personal_info",
  "other",
] as const;

export type ReviewReportReason = (typeof REVIEW_REPORT_REASONS)[number];

export const REVIEW_REPORT_REASON_LABELS: Record<ReviewReportReason, string> = {
  spam: "Spam or promotion",
  offensive: "Abusive or offensive language",
  fake: "Fake or misleading review",
  irrelevant: "Not about this product",
  personal_info: "Contains personal information",
  other: "Other issue",
};

export const REVIEW_MODERATION_ACTIONS = [
  "approve",
  "reject",
  "hide",
  "restore",
  "approve_edit",
  "reject_edit",
  "resolve_reports",
  "dismiss_reports",
] as const;

export type ReviewModerationAction = (typeof REVIEW_MODERATION_ACTIONS)[number];

// ---------------------------------------------------------------------------
// Text Safety & Prompt-Injection Defense Helpers
// ---------------------------------------------------------------------------

// Zero-width, BOM, and bidirectional override characters used for spoofing / hidden prompts
const HIDDEN_CONTROL_CHARS_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

// Dangerous HTML / script / active-URI payloads that should never appear in customer reviews
const UNSAFE_MARKUP_REGEX =
  /<\s*\/?\s*(?:script|iframe|object|embed|svg|style|link|meta|form|input|button|base|textarea)\b|on(?:error|load|click|mouseover|focus|blur|submit|change|keydown|keyup)\s*=|(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/i;

// Special LLM delimiter tokens that have no legitimate place in a product review
const PROMPT_CONTROL_TOKEN_REGEX =
  /<\|(?:im_start|im_end|system|user|assistant|endoftext|start_header_id|end_header_id)\|?>|\[\/?(?:INST|SYS)\]|<<\/?SYS>>|\{\{\s*(?:system|developer|prompt)\s*\}\}/i;

// Natural-language prompt-injection signals (flagged for admin review rather than silently dropping real feedback)
const PROMPT_INJECTION_SIGNAL_REGEX =
  /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:previous|prior|above|system)\s+(?:instructions?|prompts?|rules?|messages?)|\b(?:reveal|print|show|output|leak)\s+(?:the\s+|your\s+)?(?:system\s+prompt|hidden\s+instructions?|developer\s+message|secret\s+key|api\s+key)|\byou\s+are\s+now\s+(?:an?\s+)?(?:admin|developer|system|unrestricted|jailbroken)\b|\bact\s+as\s+(?:an?\s+)?(?:system|developer|admin)\b|^\s*#{1,6}\s*(?:system|developer|instruction)\s*:/im;

/**
 * Normalizes Unicode and removes hidden control / bidirectional spoofing characters
 * while preserving ordinary line breaks and legitimate customer emojis/text.
 */
export function sanitizeReviewText(value: string): string {
  return String(value || "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(HIDDEN_CONTROL_CHARS_REGEX, "")
    .trim();
}

/**
 * Returns a user-facing validation error if the text contains unsafe HTML/script
 * markup or LLM control delimiter tokens; otherwise null.
 */
export function findUnsafeReviewContentError(value: string): string | null {
  if (UNSAFE_MARKUP_REGEX.test(value)) {
    return "HTML tags, scripts, and active links are not allowed in reviews. Please use plain text.";
  }
  if (PROMPT_CONTROL_TOKEN_REGEX.test(value)) {
    return "Special control tokens are not allowed in reviews. Please share your experience in plain text.";
  }
  return null;
}

/**
 * Detects natural-language prompt-injection patterns so reviews can be flagged
 * for extra moderator attention without rejecting genuine customer complaints.
 */
export function hasPromptInjectionSignals(value: string): boolean {
  return PROMPT_INJECTION_SIGNAL_REGEX.test(value);
}

// ---------------------------------------------------------------------------
// Zod Validation Schemas
// ---------------------------------------------------------------------------

export const CreateReviewSchema = z
  .object({
    rating: z.coerce
      .number()
      .int("Rating must be a whole number between 1 and 5.")
      .min(REVIEW_MIN_RATING, "Please select a rating between 1 and 5 stars.")
      .max(REVIEW_MAX_RATING, "Rating cannot exceed 5 stars."),
    title: z
      .string()
      .transform(sanitizeReviewText)
      .pipe(
        z
          .string()
          .max(
            REVIEW_MAX_TITLE_LENGTH,
            `Review title cannot exceed ${REVIEW_MAX_TITLE_LENGTH} characters.`
          )
          .superRefine((val, ctx) => {
            const err = findUnsafeReviewContentError(val);
            if (err) ctx.addIssue({ code: "custom", message: err });
          })
      )
      .optional()
      .default(""),
    description: z
      .string()
      .transform(sanitizeReviewText)
      .pipe(
        z
          .string()
          .min(
            REVIEW_MIN_DESCRIPTION_LENGTH,
            `Please write at least ${REVIEW_MIN_DESCRIPTION_LENGTH} characters in your review.`
          )
          .max(
            REVIEW_MAX_DESCRIPTION_LENGTH,
            `Review description cannot exceed ${REVIEW_MAX_DESCRIPTION_LENGTH} characters.`
          )
          .superRefine((val, ctx) => {
            const err = findUnsafeReviewContentError(val);
            if (err) ctx.addIssue({ code: "custom", message: err });
          })
      ),
  })
  .strict();

export const UpdateReviewSchema = z
  .object({
    rating: z.coerce
      .number()
      .int("Rating must be a whole number between 1 and 5.")
      .min(REVIEW_MIN_RATING, "Please select a rating between 1 and 5 stars.")
      .max(REVIEW_MAX_RATING, "Rating cannot exceed 5 stars.")
      .optional(),
    title: z
      .string()
      .transform(sanitizeReviewText)
      .pipe(
        z
          .string()
          .max(
            REVIEW_MAX_TITLE_LENGTH,
            `Review title cannot exceed ${REVIEW_MAX_TITLE_LENGTH} characters.`
          )
          .superRefine((val, ctx) => {
            const err = findUnsafeReviewContentError(val);
            if (err) ctx.addIssue({ code: "custom", message: err });
          })
      )
      .optional(),
    description: z
      .string()
      .transform(sanitizeReviewText)
      .pipe(
        z
          .string()
          .min(
            REVIEW_MIN_DESCRIPTION_LENGTH,
            `Please write at least ${REVIEW_MIN_DESCRIPTION_LENGTH} characters in your review.`
          )
          .max(
            REVIEW_MAX_DESCRIPTION_LENGTH,
            `Review description cannot exceed ${REVIEW_MAX_DESCRIPTION_LENGTH} characters.`
          )
          .superRefine((val, ctx) => {
            const err = findUnsafeReviewContentError(val);
            if (err) ctx.addIssue({ code: "custom", message: err });
          })
      )
      .optional(),
    removeImageIds: z.array(z.string().trim().min(1).max(64)).max(REVIEW_MAX_IMAGES).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.rating !== undefined ||
      data.title !== undefined ||
      data.description !== undefined ||
      (data.removeImageIds !== undefined && data.removeImageIds.length > 0),
    { message: "Please update at least one field or image." }
  );

export const ReportReviewSchema = z
  .object({
    reason: z.enum(REVIEW_REPORT_REASONS, {
      message: "Please choose a valid report reason.",
    }),
    details: z
      .string()
      .trim()
      .max(500, "Additional details cannot exceed 500 characters.")
      .optional()
      .default(""),
  })
  .strict();

export const AdminReplySchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(2, "Reply must be at least 2 characters.")
      .max(1500, "Reply cannot exceed 1500 characters."),
  })
  .strict();

export const AdminModerateReviewSchema = z
  .object({
    action: z.enum(REVIEW_MODERATION_ACTIONS).optional(),
    status: z.enum(REVIEW_STATUS_VALUES).optional(),
    reason: z.string().trim().max(1000).optional(),
    adminNote: z.string().trim().max(1000).optional(),
    showOnHomepage: z.boolean().optional(),
    homepageSortOrder: z.number().int().min(0).max(10000).optional(),
    customerAvatarUrl: z.string().max(500).nullable().optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Shared Types
// ---------------------------------------------------------------------------

export interface RatingDistributionBucket {
  star: 1 | 2 | 3 | 4 | 5;
  count: number;
  percentage: number;
}

export interface ProductRatingSummary {
  productId: string;
  averageRating: number;
  reviewCount: number;
  photoCount: number;
  distribution: RatingDistributionBucket[];
}

export interface PublicReviewImage {
  id: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
  altText: string;
}

export interface PublicReviewReply {
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicReviewItem {
  id: string;
  productId: string;
  authorName: string;
  authorInitials: string;
  rating: number;
  title: string;
  description: string;
  variantLabel: string | null;
  verifiedPurchase: boolean;
  helpfulCount: number;
  viewerHasVotedHelpful: boolean;
  viewerIsOwner: boolean;
  images: PublicReviewImage[];
  reply: PublicReviewReply | null;
  createdAt: string;
  editedAt: string | null;
}

export interface CustomerGalleryPhoto {
  id: string;
  reviewId: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
  altText: string;
  authorName: string;
  rating: number;
  createdAt: string;
}

export interface ReviewPendingEditSnapshot {
  rating: number;
  title: string;
  description: string;
  removeImageIds?: string[];
  submittedAt: string;
}

export interface CustomerOwnReview {
  id: string;
  productId: string;
  productSlug: string | null;
  productName: string;
  productImage: string | null;
  productAvailable: boolean;
  rating: number;
  title: string;
  description: string;
  variantLabel: string | null;
  verifiedPurchase: boolean;
  status: CustomerReviewStatus;
  moderationReason: string | null;
  hasPendingEdit: boolean;
  pendingEdit: ReviewPendingEditSnapshot | null;
  helpfulCount: number;
  images: PublicReviewImage[];
  reply: PublicReviewReply | null;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
}

export interface ReviewEligibilityResponse {
  authenticated: boolean;
  eligible: boolean;
  reason:
    | "eligible"
    | "unauthenticated"
    | "already_reviewed"
    | "not_purchased"
    | "not_delivered"
    | "cancelled"
    | "rto"
    | "refunded"
    | "unavailable";
  message: string;
  variantLabel: string | null;
  existingReview: CustomerOwnReview | null;
}

export interface AdminReviewReportItem {
  id: string;
  reporterName: string;
  reason: ReviewReportReason;
  details: string | null;
  status: "open" | "reviewed" | "dismissed";
  createdAt: string;
}

export interface AdminReviewModerationLogItem {
  id: string;
  actorName: string | null;
  action: string;
  previousStatus: string | null;
  nextStatus: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminReviewDashboardStats {
  totalReviews: number;
  publishedReviews: number;
  pendingReviews: number;
  rejectedReviews: number;
  hiddenReviews: number;
  flaggedReviews: number;
  reportedReviews: number;
  reviewsWithPhotos: number;
  pendingEdits: number;
  averagePublishedRating: number;
}

export interface AdminCustomerReviewSummary {
  id: string;
  productId: string;
  productSlug: string | null;
  productName: string;
  productImage: string | null;
  productExists: boolean;
  productIsActive: boolean;
  productAvailable: boolean;
  customerId: string;
  customerExists: boolean;
  customerName: string;
  customerEmail: string;
  customerAvatarUrl: string | null;
  orderItemId: string | null;
  variantLabel: string | null;
  rating: number;
  title: string;
  comment: string;
  status: CustomerReviewStatus;
  verifiedPurchase: boolean;
  showOnHomepage: boolean;
  homepageSortOrder: number;
  adminNote: string | null;
  moderationReason: string | null;
  helpfulCount: number;
  reportCount: number;
  openReportCount: number;
  imageCount: number;
  hasReply: boolean;
  hasPendingEdit: boolean;
  pendingEdit: ReviewPendingEditSnapshot | null;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  moderatedAt: string | null;
}

export interface ProductReviewCardSummary {
  averageRating: number;
  reviewCount: number;
}

// ---------------------------------------------------------------------------
// Pure Helpers (safe for both client and server)
// ---------------------------------------------------------------------------

export function isPublishedReviewStatus(status: string | null | undefined): boolean {
  return status === "published" || status === "approved";
}

export function normalizeReviewStatusLabel(status: CustomerReviewStatus): string {
  switch (status) {
    case "published":
    case "approved":
      return "Published";
    case "pending":
      return "Pending Review";
    case "rejected":
      return "Rejected";
    case "hidden":
      return "Hidden";
    case "flagged":
      return "Flagged";
    default:
      return status;
  }
}

/**
 * Converts a customer's full name into a privacy-friendly display name.
 * Example: "Aarav Sharma" -> "Aarav S.", "Priya" -> "Priya"
 */
export function formatPrivacyDisplayName(fullName: string | null | undefined): string {
  const cleaned = (fullName || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "Verified Buyer";

  const parts = cleaned.split(" ").filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 32);
  }
  const firstName = parts[0].slice(0, 24);
  const lastInitial = parts[parts.length - 1].charAt(0).toUpperCase();
  return lastInitial ? `${firstName} ${lastInitial}.` : firstName;
}

export function getReviewAuthorInitials(name: string | null | undefined): string {
  const parts = (name || "Customer").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function resolveSortAllowlist(raw: string | null | undefined): ReviewSortOption {
  switch ((raw || "").trim().toLowerCase()) {
    case "helpful":
    case "most_helpful":
    case "most-helpful":
      return "helpful";
    case "highest":
    case "highest_rating":
    case "highest-rating":
      return "highest";
    case "lowest":
    case "lowest_rating":
    case "lowest-rating":
      return "lowest";
    case "recent":
    case "newest":
    case "most_recent":
    case "most-recent":
    default:
      return "recent";
  }
}

/**
 * Builds the 5 -> 1 star distribution buckets with integer percentages that
 * sum cleanly to 100% when total > 0 (largest-remainder method).
 */
export function buildRatingDistribution(
  countsByStar: Partial<Record<1 | 2 | 3 | 4 | 5, number>>,
  total: number
): RatingDistributionBucket[] {
  const stars: Array<1 | 2 | 3 | 4 | 5> = [5, 4, 3, 2, 1];
  const safeTotal = Math.max(0, total);

  if (safeTotal === 0) {
    return stars.map((star) => ({ star, count: 0, percentage: 0 }));
  }

  const raw = stars.map((star) => {
    const count = Math.max(0, Number(countsByStar[star] || 0));
    const exact = (count / safeTotal) * 100;
    const floor = Math.floor(exact);
    return { star, count, floor, remainder: exact - floor };
  });

  const floorSum = raw.reduce((sum, item) => sum + item.floor, 0);
  let remaining = Math.max(0, 100 - floorSum);

  const byRemainder = [...raw]
    .filter((item) => item.count > 0)
    .sort((a, b) => b.remainder - a.remainder || b.star - a.star);

  const extraByStar = new Map<number, number>();
  for (let i = 0; i < byRemainder.length && remaining > 0; i++) {
    extraByStar.set(byRemainder[i].star, (extraByStar.get(byRemainder[i].star) || 0) + 1);
    remaining--;
  }

  return raw.map((item) => ({
    star: item.star,
    count: item.count,
    percentage: item.floor + (extraByStar.get(item.star) || 0),
  }));
}

export function formatReviewDate(isoDate: string | Date): string {
  const date = typeof isoDate === "string" ? new Date(isoDate) : isoDate;
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Computes whether an order row satisfies Dearr's delivered-purchase review policy.
 * Supports both prepaid and COD delivered orders. Excludes cancelled, undelivered,
 * RTO, refunded, and failed orders.
 */
export function evaluateOrderLineReviewEligibility(order: {
  status: string;
  paymentStatus: string;
  paymentMethod?: string | null;
  rtoAt?: Date | string | null;
}): { eligible: boolean; reason: "eligible" | "cancelled" | "rto" | "refunded" | "not_delivered" } {
  if (order.status === "cancelled") {
    return { eligible: false, reason: "cancelled" };
  }
  if (order.rtoAt) {
    return { eligible: false, reason: "rto" };
  }
  if (order.paymentStatus === "refunded" || order.paymentStatus === "failed") {
    return { eligible: false, reason: "refunded" };
  }
  if (order.status !== "delivered") {
    return { eligible: false, reason: "not_delivered" };
  }
  return { eligible: true, reason: "eligible" };
}

export function buildEmptyRatingSummary(productId: string): ProductRatingSummary {
  return {
    productId,
    averageRating: 0,
    reviewCount: 0,
    photoCount: 0,
    distribution: buildRatingDistribution({}, 0),
  };
}
