import { ensureCatalogSeeded, requireAdmin, assertSafeOrigin, handleAuthError, jsonPrivate } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Explicit, administrator-only import of missing sample catalog records. */
export async function POST(request: Request) {
  try {
    assertSafeOrigin(request);
    await requireAdmin();
    const force = new URL(request.url).searchParams.get("force") === "true";
    const result = await ensureCatalogSeeded(force);
    return jsonPrivate({
      ok: true,
      message: result.seeded
        ? `Imported ${result.count} missing products.`
        : "No products imported.",
      ...result,
    });
  } catch (err: unknown) {
    return handleAuthError(err, "Catalog sync failed");
  }
}
