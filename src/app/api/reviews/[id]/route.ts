import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { assertSafeOrigin, handleAuthError, jsonPrivate, requireUser } from "@/lib/server";
import { UpdateReviewSchema } from "@/lib/reviews";
import {
  CustomerReviewError,
  deleteCustomerReview,
  updateCustomerReview,
} from "@/lib/server/customer-reviews";
import {
  ReviewRequestParseError,
  parseReviewRequestPayload,
} from "@/lib/server/review-request-parser";
import { safeDecodePathParam } from "@/lib/server/security-log";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * PATCH /api/reviews/[id]
 * Customer updates their own review.
 * - Already-published reviews keep the previous published version live while
 *   the edit waits in moderation (`hasPendingEdit = true`).
 * - Pending/rejected/hidden reviews update immediately and enter 'pending'.
 */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const decodedId = safeDecodePathParam(id);
    if (!decodedId || !decodedId.trim()) {
      return jsonPrivate({ ok: false, error: "Invalid review ID" }, { status: 400 });
    }
    const reviewId = decodedId.trim();

    const { rawFields, images } = await parseReviewRequestPayload(request);

    const parsed = UpdateReviewSchema.safeParse({
      ...(rawFields.rating !== undefined ? { rating: rawFields.rating } : {}),
      ...(rawFields.title !== undefined ? { title: rawFields.title } : {}),
      ...(rawFields.description !== undefined ? { description: rawFields.description } : {}),
      ...(rawFields.removeImageIds !== undefined
        ? { removeImageIds: rawFields.removeImageIds }
        : {}),
    });

    if (!parsed.success && images.length === 0) {
      const firstIssue = parsed.error.issues[0];
      return jsonPrivate(
        {
          ok: false,
          error: firstIssue?.message || "Invalid review update.",
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    // If only adding images without text field changes, validate optional fields strictly
    const validatedData = parsed.success
      ? parsed.data
      : {
          rating: undefined,
          title: undefined,
          description: undefined,
          removeImageIds: Array.isArray(rawFields.removeImageIds)
            ? rawFields.removeImageIds.filter((v): v is string => typeof v === "string")
            : undefined,
        };

    const result = await updateCustomerReview({
      reviewId,
      userId: user.id,
      rating: validatedData.rating,
      title: validatedData.title,
      description: validatedData.description,
      removeImageIds: validatedData.removeImageIds,
      newImages: images,
    });

    if (result.productSlug) {
      revalidatePath(`/product/${result.productSlug}`);
    }
    revalidatePath("/");
    revalidatePath("/shop");

    return jsonPrivate({ ok: true, review: result.review });
  } catch (err: unknown) {
    if (err instanceof ReviewRequestParseError || err instanceof CustomerReviewError) {
      return jsonPrivate(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    return handleAuthError(err, "Failed to update review");
  }
}

/**
 * DELETE /api/reviews/[id]
 * Customer deletes their own review (or admin deletes any review).
 */
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const decodedId = safeDecodePathParam(id);
    if (!decodedId || !decodedId.trim()) {
      return jsonPrivate({ ok: false, error: "Invalid review ID" }, { status: 400 });
    }
    const reviewId = decodedId.trim();

    const result = await deleteCustomerReview(reviewId, user.id, user.role === "admin");

    if (result.productSlug) {
      revalidatePath(`/product/${result.productSlug}`);
    }
    revalidatePath("/");
    revalidatePath("/shop");

    return jsonPrivate({ ok: true, deleted: result.deleted });
  } catch (err: unknown) {
    if (err instanceof CustomerReviewError) {
      return jsonPrivate(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    return handleAuthError(err, "Failed to delete review");
  }
}
