import { NextRequest } from "next/server";
import { requireAdmin, handleAuthError, jsonPrivate } from "@/lib/server";
import { listAdminReviews } from "@/lib/server/review";
import type { ReviewStatus } from "@/lib/admin-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/admin/reviews — List reviews for Admin Moderation & Homepage Curation.
 * Enforces requireAdmin(). Returns sanitized review records with real DB product metadata.
 */
export async function GET(request: NextRequest) {
  try {
    await requireAdmin();

    const url = new URL(request.url);
    const search = url.searchParams.get("search") || undefined;
    const statusParam = url.searchParams.get("status") as ReviewStatus | "ALL" | null;
    const ratingParam = url.searchParams.get("rating");
    const homepageOnly = url.searchParams.get("homepageOnly") === "true";

    const reviews = await listAdminReviews({
      search,
      status: statusParam || undefined,
      rating: ratingParam ? parseInt(ratingParam, 10) : undefined,
      homepageOnly,
    });

    return jsonPrivate({
      ok: true,
      reviews,
    });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to retrieve reviews");
  }
}
