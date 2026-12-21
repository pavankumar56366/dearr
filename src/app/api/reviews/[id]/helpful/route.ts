import { NextRequest } from "next/server";
import { assertSafeOrigin, handleAuthError, jsonPrivate, requireUser } from "@/lib/server";
import { CustomerReviewError, toggleHelpfulVote } from "@/lib/server/customer-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/reviews/[id]/helpful — Mark a published review as helpful.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;

    const result = await toggleHelpfulVote(decodeURIComponent(id).trim(), user.id, "add");
    return jsonPrivate({ ok: true, ...result });
  } catch (err: unknown) {
    if (err instanceof CustomerReviewError) {
      return jsonPrivate({ ok: false, error: err.message }, { status: err.statusCode });
    }
    return handleAuthError(err, "Failed to record helpful vote");
  }
}

/**
 * DELETE /api/reviews/[id]/helpful — Remove current user's helpful vote.
 */
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;

    const result = await toggleHelpfulVote(decodeURIComponent(id).trim(), user.id, "remove");
    return jsonPrivate({ ok: true, ...result });
  } catch (err: unknown) {
    if (err instanceof CustomerReviewError) {
      return jsonPrivate({ ok: false, error: err.message }, { status: err.statusCode });
    }
    return handleAuthError(err, "Failed to remove helpful vote");
  }
}
