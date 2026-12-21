import { NextRequest, NextResponse } from "next/server";
import { handleAuthError } from "@/lib/server";
import { REVIEW_GALLERY_DEFAULT_LIMIT } from "@/lib/reviews";
import {
  getProductRatingSummary,
  getPublishedProductPhotos,
  resolveProductForReview,
} from "@/lib/server/customer-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

/**
 * GET /api/products/[slug]/reviews/summary
 * Returns aggregate rating summary, star distribution, and optionally customer photos.
 * Only published reviews are counted.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { slug } = await context.params;
    const product = await resolveProductForReview(decodeURIComponent(slug), false);
    if (!product) {
      return NextResponse.json({ ok: false, error: "Product not found" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const includePhotos =
      searchParams.get("includePhotos") === "true" || searchParams.get("includePhotos") === "1";

    const [summary, photos] = await Promise.all([
      getProductRatingSummary(product.id),
      includePhotos
        ? getPublishedProductPhotos(product.id, REVIEW_GALLERY_DEFAULT_LIMIT)
        : Promise.resolve(null),
    ]);

    const response = NextResponse.json({
      ok: true,
      summary,
      ...(photos ? { photos } : {}),
    });
    response.headers.set(
      "Cache-Control",
      "public, max-age=30, stale-while-revalidate=120"
    );
    return response;
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to load rating summary");
  }
}
