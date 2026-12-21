import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { assertSafeOrigin, handleAuthError, jsonPrivate, requireAdmin } from "@/lib/server";
import { AdminReplySchema } from "@/lib/reviews";
import {
  CustomerReviewError,
  deleteAdminReviewReply,
  upsertAdminReviewReply,
} from "@/lib/server/customer-reviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function handleUpsert(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const admin = await requireAdmin();
    const { id } = await context.params;
    const reviewId = decodeURIComponent(id).trim();

    const rawBody = await request.json().catch(() => null);
    const parsed = AdminReplySchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return jsonPrivate(
        { ok: false, error: firstIssue?.message || "Invalid reply text." },
        { status: 400 }
      );
    }

    const result = await upsertAdminReviewReply(reviewId, admin.id, parsed.data.body);

    if (result.productSlug) {
      revalidatePath(`/product/${result.productSlug}`);
    }

    return jsonPrivate({ ok: true, reply: result.reply });
  } catch (err: unknown) {
    if (err instanceof CustomerReviewError) {
      return jsonPrivate({ ok: false, error: err.message }, { status: err.statusCode });
    }
    return handleAuthError(err, "Failed to save official reply");
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  return handleUpsert(request, context);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return handleUpsert(request, context);
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    assertSafeOrigin(request);
    const admin = await requireAdmin();
    const { id } = await context.params;
    const reviewId = decodeURIComponent(id).trim();

    const result = await deleteAdminReviewReply(reviewId, admin.id);

    if (result.productSlug) {
      revalidatePath(`/product/${result.productSlug}`);
    }

    return jsonPrivate({ ok: true, deleted: result.deleted });
  } catch (err: unknown) {
    if (err instanceof CustomerReviewError) {
      return jsonPrivate({ ok: false, error: err.message }, { status: err.statusCode });
    }
    return handleAuthError(err, "Failed to delete official reply");
  }
}
