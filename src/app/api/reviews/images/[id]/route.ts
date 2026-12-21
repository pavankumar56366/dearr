import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/server";
import { getReviewImageForServing } from "@/lib/server/customer-reviews";
import { safeDecodePathParam } from "@/lib/server/security-log";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/reviews/images/[id]
 * Serves sanitized review images from private storage outside public/.
 * - Published review + published image: served publicly with cache headers.
 * - Pending / rejected / hidden / revision images: strictly restricted to
 *   the review owner or an authenticated administrator (401/403 otherwise).
 */
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const decodedId = safeDecodePathParam(id);
    if (!decodedId || !decodedId.trim()) {
      return NextResponse.json(
        { ok: false, error: "Invalid image ID" },
        { status: 400, headers: { "Cache-Control": "private, no-store, max-age=0" } }
      );
    }
    const { searchParams } = new URL(request.url);
    const variant = searchParams.get("variant") === "thumb" ? "thumb" : "main";

    const viewer = await getCurrentUser().catch(() => null);
    const result = await getReviewImageForServing(
      decodedId.trim(),
      variant,
      viewer ? { id: viewer.id, role: viewer.role } : null
    );

    if (!result.allowed) {
      return NextResponse.json(
        { ok: false, error: result.statusCode === 404 ? "Image not found" : "Access denied" },
        {
          status: result.statusCode,
          headers: { "Cache-Control": "private, no-store, max-age=0" },
        }
      );
    }

    const body = new Uint8Array(result.buffer);
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": result.mimeType,
        "Content-Length": String(body.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
        "Cache-Control": result.isPublic
          ? "public, max-age=86400, stale-while-revalidate=604800"
          : "private, no-cache, no-store, max-age=0, must-revalidate",
      },
    });
  } catch (err) {
    console.error("[GET /api/reviews/images/[id]]", err);
    return NextResponse.json(
      { ok: false, error: "Failed to load review image" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
