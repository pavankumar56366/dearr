import { handleAuthError, jsonPrivate, requireUser } from "@/lib/server";
import { listCustomerOwnReviews } from "@/lib/server/customer-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/account/reviews
 * Returns all non-deleted reviews submitted by the currently authenticated customer,
 * including pending, published, rejected, and hidden statuses plus moderation feedback.
 */
export async function GET() {
  try {
    const user = await requireUser();
    const reviews = await listCustomerOwnReviews(user.id);

    return jsonPrivate({
      ok: true,
      reviews,
    });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to load your reviews");
  }
}
