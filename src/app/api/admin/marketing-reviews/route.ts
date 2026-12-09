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
  createAdminMarketingReview,
  listAdminMarketingReviews,
  MarketingReviewValidationError,
} from "@/lib/server/marketing-review";
import type { MarketingReviewStatus } from "@/lib/admin-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CreateMarketingReviewSchema = z.object({
  productId: z.string().min(1).max(64),
  title: z.string().min(1).max(255),
  content: z.string().min(1).max(2000),
  badgeLabel: z.enum(["Promotional", "Brand Highlight"]).optional(),
  mediaUrl: z.string().max(500).nullable().optional(),
  status: z.enum(["draft", "published", "disabled"]).optional(),
  showOnHomepage: z.boolean().optional(),
});

/**
 * GET /api/admin/marketing-reviews — List admin-authored promotional highlights.
 */
export async function GET(request: NextRequest) {
  try {
    await requireAdmin();

    const url = new URL(request.url);
    const search = url.searchParams.get("search") || undefined;
    const status = url.searchParams.get("status") as MarketingReviewStatus | "ALL" | null;
    const homepageOnly = url.searchParams.get("homepageOnly") === "true";

    const marketingReviews = await listAdminMarketingReviews({
      search,
      status: status || undefined,
      homepageOnly,
    });

    return jsonPrivate({ ok: true, marketingReviews });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to retrieve marketing reviews");
  }
}

/**
 * POST /api/admin/marketing-reviews — Create a draft or published marketing review card.
 */
export async function POST(request: NextRequest) {
  try {
    assertSafeOrigin(request);
    const admin = await requireAdmin();

    const rawBody = await request.json().catch(() => null);
    const parsed = CreateMarketingReviewSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonPrivate(
        { ok: false, error: "Invalid marketing review payload" },
        { status: 400 }
      );
    }

    const marketingReview = await createAdminMarketingReview(parsed.data, admin.id);
    if (marketingReview.status === "published" && marketingReview.showOnHomepage) {
      revalidatePath("/");
    }

    return jsonPrivate({ ok: true, marketingReview }, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof MarketingReviewValidationError) {
      return jsonPrivate({ ok: false, error: err.message }, { status: err.statusCode });
    }
    return handleAuthError(err, "Failed to create marketing review");
  }
}
