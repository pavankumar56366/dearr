import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, handleAuthError, assertSafeOrigin, jsonPrivate } from "@/lib/server";
import { getAdminReviewById, updateAdminReview } from "@/lib/server/review";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ReviewPatchSchema = z.object({
  status: z.enum(["pending", "approved", "rejected", "flagged"]).optional(),
  adminNote: z.string().max(1000).optional(),
  showOnHomepage: z.boolean().optional(),
  homepageSortOrder: z.number().int().min(0).max(10000).optional(),
  customerAvatarUrl: z.string().max(500).nullable().optional(),
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/admin/reviews/[id] — Fetch single review details for admin moderation.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);

    const review = await getAdminReviewById(decodedId);
    if (!review) {
      return jsonPrivate({ ok: false, error: "Review not found" }, { status: 404 });
    }

    return jsonPrivate({ ok: true, review });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to retrieve review details");
  }
}

/**
 * PATCH /api/admin/reviews/[id] — Moderate review status, internal notes, homepage flag, order, or avatar.
 */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    await requireAdmin();
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);

    const rawBody = await request.json().catch(() => null);
    const parsed = ReviewPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonPrivate({ ok: false, error: "Invalid review update payload" }, { status: 400 });
    }

    let updated;
    try {
      updated = await updateAdminReview(decodedId, parsed.data);
    } catch (validationErr: unknown) {
      return jsonPrivate(
        {
          ok: false,
          error: validationErr instanceof Error ? validationErr.message : "Invalid review update",
        },
        { status: 400 }
      );
    }

    if (!updated) {
      return jsonPrivate({ ok: false, error: "Review not found or update failed" }, { status: 404 });
    }

    revalidatePath("/");

    return jsonPrivate({ ok: true, review: updated });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to moderate review");
  }
}
