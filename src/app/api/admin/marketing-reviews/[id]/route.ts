import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  requireAdmin,
  handleAuthError,
  assertSafeOrigin,
  jsonPrivate,
} from "@/lib/server";
import {
  deleteAdminMarketingReview,
  getAdminMarketingReviewById,
  MarketingReviewValidationError,
  updateAdminMarketingReview,
} from "@/lib/server/marketing-review";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UpdateMarketingReviewSchema = z.object({
  productId: z.string().min(1).max(64).optional(),
  title: z.string().min(1).max(255).optional(),
  content: z.string().min(1).max(2000).optional(),
  badgeLabel: z.enum(["Promotional", "Brand Highlight"]).optional(),
  mediaUrl: z.string().max(500).nullable().optional(),
  status: z.enum(["draft", "published", "disabled"]).optional(),
  showOnHomepage: z.boolean().optional(),
  homepageSortOrder: z.number().int().min(0).max(10000).optional(),
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/admin/marketing-reviews/[id] — Fetch a single marketing review.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const item = await getAdminMarketingReviewById(decodeURIComponent(id));
    if (!item) {
      return jsonPrivate({ ok: false, error: "Marketing review not found" }, { status: 404 });
    }
    return jsonPrivate({ ok: true, marketingReview: item });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to load marketing review");
  }
}

/**
 * PATCH /api/admin/marketing-reviews/[id] — Update, enable/disable, draft, publish, or toggle homepage display.
 */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    await requireAdmin();
    const { id } = await context.params;

    const rawBody = await request.json().catch(() => null);
    const parsed = UpdateMarketingReviewSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonPrivate({ ok: false, error: "Invalid update payload" }, { status: 400 });
    }

    const updated = await updateAdminMarketingReview(decodeURIComponent(id), parsed.data);
    if (!updated) {
      return jsonPrivate({ ok: false, error: "Marketing review not found" }, { status: 404 });
    }

    revalidatePath("/");

    return jsonPrivate({ ok: true, marketingReview: updated });
  } catch (err: unknown) {
    if (err instanceof MarketingReviewValidationError) {
      return jsonPrivate({ ok: false, error: err.message }, { status: err.statusCode });
    }
    return handleAuthError(err, "Failed to update marketing review");
  }
}

/**
 * DELETE /api/admin/marketing-reviews/[id] — Remove an admin-created marketing review (preserves linked product).
 */
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    await requireAdmin();
    const { id } = await context.params;

    const deleted = await deleteAdminMarketingReview(decodeURIComponent(id));
    if (!deleted) {
      return jsonPrivate({ ok: false, error: "Marketing review not found" }, { status: 404 });
    }

    revalidatePath("/");

    return jsonPrivate({ ok: true });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to delete marketing review");
  }
}
