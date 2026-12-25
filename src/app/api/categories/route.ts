import { NextResponse } from "next/server";
import {
  listCategories,
  getPopularCategories,
  recordCategoryView,
  assertSafeOrigin,
  checkRateLimit,
  handleAuthError,
} from "@/lib/server";
import { getClientIp } from "@/lib/server/security-log";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/categories
 * Public endpoint returning active categories for storefront display.
 *
 * Query params:
 * - popular: "true" | "1" (returns top browsing popular active categories, max limit)
 * - limit: number (defaults to 3 for popular, max 10)
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const popularParam = searchParams.get("popular");

    if (popularParam === "true" || popularParam === "1") {
      const parsedLimit = Number.parseInt(searchParams.get("limit") || "3", 10);
      const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(parsedLimit, 10)) : 3;
      const popular = await getPopularCategories(limit);
      return NextResponse.json({
        ok: true,
        categories: popular.map((c) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          description: c.description,
          imageUrl: c.imageUrl ?? null,
          isActive: c.isActive,
          productCount: c.activeProductCount ?? c.productCount ?? 0,
          viewCount: c.viewCount ?? 0,
        })),
      });
    }

    const categories = await listCategories({ isActive: true, includeProductCounts: true });

    return NextResponse.json({
      ok: true,
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        imageUrl: c.imageUrl ?? null,
        isActive: c.isActive,
        productCount: c.activeProductCount ?? c.productCount ?? 0,
      })),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[GET /api/categories]", message);
    return NextResponse.json(
      { ok: false, error: "Failed to retrieve categories" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/categories
 * Records category browsing activity with session deduplication.
 */
export async function POST(req: Request) {
  try {
    assertSafeOrigin(req);
    const clientIp = getClientIp(req);
    const rl = await checkRateLimit(`category_view:${clientIp}`, 60, 60);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: "Too many requests" },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON body" },
        { status: 400 }
      );
    }
    const payload = body as Record<string, unknown>;
    const rawCat = payload.categoryId ?? payload.category_id ?? payload.id ?? payload.slug;
    const rawSession = payload.sessionHash ?? payload.session_hash;

    if (!rawCat || typeof rawCat !== "string" || !rawCat.trim() || rawCat.trim().length > 120) {
      return NextResponse.json(
        { ok: false, error: "Valid categoryId is required" },
        { status: 400 }
      );
    }

    const sessionHash =
      typeof rawSession === "string" && rawSession.trim().length > 0 && rawSession.trim().length <= 128
        ? rawSession.trim()
        : undefined;

    const recorded = await recordCategoryView(rawCat.trim(), sessionHash);
    return NextResponse.json({ ok: true, recorded });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to record category view");
  }
}
