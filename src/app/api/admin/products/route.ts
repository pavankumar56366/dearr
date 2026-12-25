import { NextResponse } from "next/server";
import {
  requireAdmin,
  handleAuthError,
  listProducts,
  createProduct,
  parseAdminProductMutationBody,
  ProductValidationError,
  ProductListFilters,
  assertSafeOrigin,
  jsonPrivate,
} from "@/lib/server";
import { classifyProductDbError } from "@/lib/server/product-error";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/admin/products
 * Administrator endpoint to list products (including inactive items).
 */
export async function GET(request: Request) {
  try {
    await requireAdmin();

    const { searchParams } = new URL(request.url);

    const categoryParam = searchParams.get("category")?.trim();
    const searchParam = searchParams.get("search")?.trim();
    const sortParam = searchParams.get("sort")?.trim() as any;
    const pageParam = parseInt(searchParams.get("page") || "1", 10);
    const pageSizeParam = parseInt(searchParams.get("pageSize") || "24", 10);
    const activeParam = searchParams.get("isActive")?.toLowerCase().trim();

    const filters: ProductListFilters = {
      page: isNaN(pageParam) ? 1 : pageParam,
      pageSize: isNaN(pageSizeParam) ? 24 : pageSizeParam,
    };

    // For admin, isActive can be filtered specifically or left undefined to return all
    if (activeParam === "true" || activeParam === "1") {
      filters.isActive = true;
    } else if (activeParam === "false" || activeParam === "0") {
      filters.isActive = false;
    } else {
      // By default, admin view shows all products (active and inactive)
      filters.isActive = undefined;
    }

    if (categoryParam) {
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(categoryParam)) {
        filters.categoryId = categoryParam;
      } else {
        filters.categorySlug = categoryParam;
      }
    }

    if (searchParam) {
      filters.search = searchParam;
    }

    if (["price-asc", "price-desc", "featured", "newest"].includes(sortParam)) {
      filters.sort = sortParam;
    }

    const result = await listProducts(filters);

    return jsonPrivate({
      ok: true,
      products: result.products,
      pagination: result.pagination,
    });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to retrieve admin products");
  }
}

/**
 * POST /api/admin/products
 * Administrator endpoint to create a new product.
 */
export async function POST(request: Request) {
  try {
    assertSafeOrigin(request);
    await requireAdmin();

    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { ok: false, error: "Request body must be a valid JSON object" },
        { status: 400 }
      );
    }

    const normalized = parseAdminProductMutationBody(body);
    const created = await createProduct({
      id: body.id,
      name: normalized.name ?? body.name,
      description: normalized.description ?? body.description,
      price: normalized.price ?? body.price,
      categoryId: normalized.categoryId,
      slug: normalized.slug,
      compareAtPrice: normalized.compareAtPrice,
      stockQuantity: normalized.stockQuantity ?? 0,
      isFeatured: normalized.isFeatured,
      isActive: normalized.isActive,
      hasColors: normalized.hasColors,
      codEnabled: normalized.codEnabled,
      codFee: normalized.codFee,
      dispatchLeadDays: normalized.dispatchLeadDays,
      dispatchTimelineText: normalized.dispatchTimelineText,
      images: normalized.images,
      variants: normalized.variants,
      colors: normalized.colors,
    });

    return NextResponse.json(
      {
        ok: true,
        product: created,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof ProductValidationError) {
      return NextResponse.json(
        { ok: false, error: err.message, code: "VALIDATION_ERROR" },
        { status: err.statusCode }
      );
    }
    const dbErr = classifyProductDbError(err);
    if (dbErr) {
      return NextResponse.json(
        { ok: false, error: dbErr.error, code: dbErr.code, hint: dbErr.hint },
        { status: dbErr.statusCode }
      );
    }
    return handleAuthError(err, "Failed to create product");
  }
}
