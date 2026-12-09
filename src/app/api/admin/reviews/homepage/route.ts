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
  listPublicHomepageShowcase,
  updateHomepageReviewsSelection,
} from "@/lib/server/review";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SelectionRefSchema = z.object({
  kind: z.enum(["customer", "marketing"]),
  id: z.string().min(1).max(64),
});

const PublishHomepageReviewsSchema = z
  .object({
    selectedIds: z.array(z.string().min(1).max(64)).max(50).optional(),
    selectedItems: z.array(SelectionRefSchema).max(50).optional(),
    statusOverrides: z
      .record(z.string().min(1).max(64), z.enum(["pending", "approved", "rejected", "flagged"]))
      .optional(),
    customerStatusOverrides: z
      .record(z.string().min(1).max(64), z.enum(["pending", "approved", "rejected", "flagged"]))
      .optional(),
    marketingStatusOverrides: z
      .record(z.string().min(1).max(64), z.enum(["draft", "published", "disabled"]))
      .optional(),
  })
  .refine(
    (val) => Array.isArray(val.selectedItems) || Array.isArray(val.selectedIds),
    "Either selectedItems or selectedIds is required"
  );

/**
 * GET /api/admin/reviews/homepage — Fetch the currently live published homepage showcase cards.
 */
export async function GET() {
  try {
    await requireAdmin();
    const homepageReviews = await listPublicHomepageShowcase(50);
    return jsonPrivate({ ok: true, homepageReviews });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to retrieve homepage reviews");
  }
}

/**
 * PUT /api/admin/reviews/homepage — Atomically publish mixed customer & marketing homepage selection and order.
 */
export async function PUT(request: NextRequest) {
  try {
    assertSafeOrigin(request);
    await requireAdmin();

    const rawBody = await request.json().catch(() => null);
    const parsed = PublishHomepageReviewsSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonPrivate(
        {
          ok: false,
          error: "Invalid homepage review selection payload",
        },
        { status: 400 }
      );
    }

    const { reviews, marketingReviews } = await updateHomepageReviewsSelection(parsed.data);
    const homepageReviews = await listPublicHomepageShowcase(50);

    revalidatePath("/");

    return jsonPrivate({
      ok: true,
      reviews,
      marketingReviews,
      homepageReviews,
    });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to publish homepage reviews");
  }
}
