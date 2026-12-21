import { NextRequest } from "next/server";
import { requireAdmin, handleAuthError, jsonPrivate } from "@/lib/server";
import { listAdminCustomerReviews } from "@/lib/server/customer-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/admin/reviews — List customer reviews with dashboard stats, server-side
 * search, filtering, and pagination for Admin Moderation & Homepage Curation.
 * Enforces requireAdmin().
 */
export async function GET(request: NextRequest) {
  try {
    await requireAdmin();

    const url = new URL(request.url);
    const search = url.searchParams.get("search") || undefined;
    const product = url.searchParams.get("product") || undefined;
    const customer = url.searchParams.get("customer") || undefined;
    const statusParam = url.searchParams.get("status") || undefined;
    const ratingRaw = url.searchParams.get("rating");
    const ratingNum =
      ratingRaw && /^[1-5]$/.test(ratingRaw.trim()) ? Number(ratingRaw.trim()) : undefined;
    const dateFrom = url.searchParams.get("dateFrom") || undefined;
    const dateTo = url.searchParams.get("dateTo") || undefined;
    const reportedOnly = url.searchParams.get("reportedOnly") === "true";
    const withPhotosOnly = url.searchParams.get("withPhotosOnly") === "true";
    const pendingEditsOnly = url.searchParams.get("pendingEditsOnly") === "true";
    const homepageOnly = url.searchParams.get("homepageOnly") === "true";
    const pageRaw = parseInt(url.searchParams.get("page") || "1", 10);
    const pageSizeRaw = parseInt(url.searchParams.get("pageSize") || "50", 10);

    const result = await listAdminCustomerReviews({
      search,
      product,
      customer,
      status: statusParam,
      rating: ratingNum,
      dateFrom,
      dateTo,
      reportedOnly,
      withPhotosOnly,
      pendingEditsOnly,
      homepageOnly,
      page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
      pageSize: Number.isFinite(pageSizeRaw) && pageSizeRaw > 0 ? Math.min(pageSizeRaw, 100) : 50,
    });

    return jsonPrivate({
      ok: true,
      reviews: result.reviews,
      stats: result.stats,
      pagination: result.pagination,
    });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to retrieve reviews");
  }
}
