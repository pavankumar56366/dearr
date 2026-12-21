import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  assertSafeOrigin,
  getCurrentUser,
  handleAuthError,
  jsonPrivate,
  requireUser,
} from "@/lib/server";
import {
  CreateReviewSchema,
  REVIEW_GALLERY_DEFAULT_LIMIT,
  REVIEW_PAGE_SIZE_DEFAULT,
  REVIEW_PAGE_SIZE_MAX,
  resolveSortAllowlist,
} from "@/lib/reviews";
import {
  CustomerReviewError,
  createCustomerReview,
  getProductRatingSummary,
  getPublishedProductPhotos,
  listPublishedProductReviews,
  resolveProductForReview,
} from "@/lib/server/customer-reviews";
import {
  ReviewRequestParseError,
  parseReviewRequestPayload,
} from "@/lib/server/review-request-parser";
import { safeDecodePathParam } from "@/lib/server/security-log";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

/**
 * GET /api/products/[slug]/reviews
 * Accepts either a product UUID or URL slug.
 * Query params: page, pageSize (max 25), sort (recent|helpful|highest|lowest),
 *               rating (1-5), withPhotos (true|1), includeSummary (1), includeGallery (1).
 *
 * Returns only published reviews and privacy-safe author display names.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { slug } = await context.params;
    const decodedSlug = safeDecodePathParam(slug);
    if (!decodedSlug) {
      return NextResponse.json({ ok: false, error: "Invalid product identifier" }, { status: 400 });
    }
    const product = await resolveProductForReview(decodedSlug, false);
    if (!product) {
      return NextResponse.json({ ok: false, error: "Product not found" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const pageRaw = parseInt(searchParams.get("page") || "1", 10);
    const pageSizeRaw = parseInt(
      searchParams.get("pageSize") || String(REVIEW_PAGE_SIZE_DEFAULT),
      10
    );
    const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const pageSize =
      Number.isFinite(pageSizeRaw) && pageSizeRaw > 0
        ? Math.min(pageSizeRaw, REVIEW_PAGE_SIZE_MAX)
        : REVIEW_PAGE_SIZE_DEFAULT;

    const sort = resolveSortAllowlist(searchParams.get("sort"));
    const ratingParam = searchParams.get("rating");
    let rating: number | null = null;
    if (ratingParam && /^[1-5]$/.test(ratingParam.trim())) {
      rating = Number(ratingParam.trim());
    }
    const withPhotos =
      searchParams.get("withPhotos") === "true" || searchParams.get("withPhotos") === "1";
    const includeSummary =
      searchParams.get("includeSummary") === "true" ||
      searchParams.get("includeSummary") === "1";
    const includeGallery =
      searchParams.get("includeGallery") === "true" ||
      searchParams.get("includeGallery") === "1";

    // Optional viewer session (never throws for guests; prevents public CDN caching when personalized)
    const viewer = await getCurrentUser().catch(() => null);

    const [listing, summary, gallery] = await Promise.all([
      listPublishedProductReviews(
        product.id,
        { page, pageSize, sort, rating, withPhotos },
        viewer?.id ?? null
      ),
      includeSummary ? getProductRatingSummary(product.id) : Promise.resolve(null),
      includeGallery
        ? getPublishedProductPhotos(product.id, REVIEW_GALLERY_DEFAULT_LIMIT)
        : Promise.resolve(null),
    ]);

    const payload = {
      ok: true,
      productId: product.id,
      reviews: listing.reviews,
      pagination: listing.pagination,
      ...(summary ? { summary } : {}),
      ...(gallery ? { gallery } : {}),
    };

    if (viewer) {
      return jsonPrivate(payload);
    }

    const response = NextResponse.json(payload);
    response.headers.set(
      "Cache-Control",
      "public, max-age=30, stale-while-revalidate=120"
    );
    return response;
  } catch (err: unknown) {
    if (err instanceof CustomerReviewError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    return handleAuthError(err, "Failed to load product reviews");
  }
}

/**
 * POST /api/products/[slug]/reviews
 * Creates a new customer review (starts as 'pending' for admin moderation).
 * Enforces server-verified login, CSRF origin check, delivered order ownership,
 * duplicate prevention, rate limiting, Zod validation, and image sanitization.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const user = await requireUser();
    const { slug } = await context.params;
    const decodedSlug = safeDecodePathParam(slug);
    if (!decodedSlug) {
      return jsonPrivate({ ok: false, error: "Invalid product identifier" }, { status: 400 });
    }
    const product = await resolveProductForReview(decodedSlug, false);
    if (!product) {
      return jsonPrivate({ ok: false, error: "Product not found" }, { status: 404 });
    }

    const { rawFields, images } = await parseReviewRequestPayload(request);
    const parsed = CreateReviewSchema.safeParse({
      rating: rawFields.rating,
      title: rawFields.title ?? "",
      description: rawFields.description ?? rawFields.comment,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return jsonPrivate(
        {
          ok: false,
          error: firstIssue?.message || "Invalid review submission.",
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const review = await createCustomerReview({
      productId: product.id,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
      },
      rating: parsed.data.rating,
      title: parsed.data.title,
      description: parsed.data.description,
      images,
    });

    revalidatePath(`/product/${product.slug}`);

    return jsonPrivate({ ok: true, review }, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof ReviewRequestParseError || err instanceof CustomerReviewError) {
      return jsonPrivate(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    return handleAuthError(err, "Failed to submit review");
  }
}
