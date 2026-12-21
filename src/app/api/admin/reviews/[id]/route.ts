import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdmin, handleAuthError, assertSafeOrigin, jsonPrivate } from "@/lib/server";
import { AdminModerateReviewSchema } from "@/lib/reviews";
import {
  CustomerReviewError,
  deleteCustomerReview,
  getAdminCustomerReviewDetail,
  moderateAdminReview,
} from "@/lib/server/customer-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/admin/reviews/[id] — Full review details including private images,
 * customer reports, official Dearr reply, pending edits, and moderation audit history.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id).trim();

    const review = await getAdminCustomerReviewDetail(decodedId);
    if (!review) {
      return jsonPrivate({ ok: false, error: "Review not found" }, { status: 404 });
    }

    return jsonPrivate({ ok: true, review });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to retrieve review details");
  }
}

/**
 * PATCH /api/admin/reviews/[id] — Moderate review status, approve/reject pending edits,
 * resolve/dismiss reports, update internal notes, homepage curation, or avatar URL.
 * Admins cannot alter customer review text or customer star ratings.
 */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const admin = await requireAdmin();
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id).trim();

    const rawBody = await request.json().catch(() => null);
    const parsed = AdminModerateReviewSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return jsonPrivate(
        { ok: false, error: firstIssue?.message || "Invalid review update payload" },
        { status: 400 }
      );
    }

    const result = await moderateAdminReview(decodedId, admin.id, parsed.data);

    revalidatePath("/");
    revalidatePath("/shop");
    if (result.productSlug) {
      revalidatePath(`/product/${result.productSlug}`);
    }

    return jsonPrivate({ ok: true, review: result.review });
  } catch (err: unknown) {
    if (err instanceof CustomerReviewError) {
      return jsonPrivate({ ok: false, error: err.message }, { status: err.statusCode });
    }
    return handleAuthError(err, "Failed to moderate review");
  }
}

/**
 * DELETE /api/admin/reviews/[id] — Soft-delete review, remove private image files,
 * audit-log the deletion, and invalidate storefront caches.
 */
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const admin = await requireAdmin();
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id).trim();

    const result = await deleteCustomerReview(decodedId, admin.id, true);

    revalidatePath("/");
    revalidatePath("/shop");
    if (result.productSlug) {
      revalidatePath(`/product/${result.productSlug}`);
    }

    return jsonPrivate({ ok: true, deleted: result.deleted });
  } catch (err: unknown) {
    if (err instanceof CustomerReviewError) {
      return jsonPrivate({ ok: false, error: err.message }, { status: err.statusCode });
    }
    return handleAuthError(err, "Failed to delete review");
  }
}
