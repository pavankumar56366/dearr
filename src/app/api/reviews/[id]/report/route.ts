import { NextRequest } from "next/server";
import { assertSafeOrigin, handleAuthError, jsonPrivate, requireUser } from "@/lib/server";
import { ReportReviewSchema } from "@/lib/reviews";
import { CustomerReviewError, reportReview } from "@/lib/server/customer-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/reviews/[id]/report — Report a published review for moderation review.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;

    const rawBody = await request.json().catch(() => null);
    const parsed = ReportReviewSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return jsonPrivate(
        { ok: false, error: firstIssue?.message || "Invalid report submission." },
        { status: 400 }
      );
    }

    const result = await reportReview({
      reviewId: decodeURIComponent(id).trim(),
      userId: user.id,
      reason: parsed.data.reason,
      details: parsed.data.details,
    });

    return jsonPrivate({ ok: true, ...result }, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof CustomerReviewError) {
      return jsonPrivate({ ok: false, error: err.message }, { status: err.statusCode });
    }
    return handleAuthError(err, "Failed to submit review report");
  }
}
