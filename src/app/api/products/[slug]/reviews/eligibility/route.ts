import { NextRequest } from "next/server";
import { getCurrentUser, handleAuthError, jsonPrivate } from "@/lib/server";
import {
  checkReviewEligibility,
  resolveProductForReview,
} from "@/lib/server/customer-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

/**
 * GET /api/products/[slug]/reviews/eligibility
 * Personalized endpoint — strictly private, never cached publicly.
 * Determines whether the currently logged-in user can review the product,
 * or returns their existing review with status & moderation feedback.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { slug } = await context.params;
    const product = await resolveProductForReview(decodeURIComponent(slug), false);
    if (!product) {
      return jsonPrivate({ ok: false, error: "Product not found" }, { status: 404 });
    }

    const user = await getCurrentUser().catch(() => null);
    const eligibility = await checkReviewEligibility(product.id, user?.id ?? null);

    return jsonPrivate({
      ok: true,
      productId: product.id,
      ...eligibility,
    });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to verify review eligibility");
  }
}
