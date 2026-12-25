import { NextResponse } from "next/server";
import {
  requireAdmin,
  handleAuthError,
  findProductById,
  findProductBySlug,
  updateProduct,
  deactivateProduct,
  parseAdminProductMutationBody,
  ProductValidationError,
  assertSafeOrigin,
  jsonPrivate,
} from "@/lib/server";
import { classifyProductDbError } from "@/lib/server/product-error";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/admin/products/[id]
 * Administrator endpoint to retrieve a single product by ID or slug (including inactive).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();

    const { id } = await params;
    const cleanId = id?.trim();

    if (!cleanId) {
      return NextResponse.json(
        { ok: false, error: "Product ID is required" },
        { status: 400 }
      );
    }

    let product = await findProductById(cleanId, true);
    if (!product) {
      product = await findProductBySlug(cleanId, true);
    }

    if (!product) {
      return NextResponse.json(
        { ok: false, error: "Product not found" },
        { status: 404 }
      );
    }

    return jsonPrivate({
      ok: true,
      product,
    });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to retrieve product");
  }
}

/**
 * PATCH /api/admin/products/[id]
 * Administrator endpoint to update an existing product.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    assertSafeOrigin(request);
    await requireAdmin();

    const { id } = await params;
    const cleanId = id?.trim();

    if (!cleanId) {
      return NextResponse.json(
        { ok: false, error: "Product ID is required" },
        { status: 400 }
      );
    }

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

    let targetId = cleanId;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId)) {
      const prodBySlug = await findProductBySlug(cleanId, true);
      if (prodBySlug) {
        targetId = prodBySlug.id;
      }
    }

    const updated = await updateProduct(targetId, parseAdminProductMutationBody(body));

    if (!updated) {
      return NextResponse.json(
        { ok: false, error: "Product not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      product: updated,
    });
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
    return handleAuthError(err, "Failed to update product");
  }
}

/**
 * DELETE /api/admin/products/[id]
 * Administrator endpoint to soft-deactivate a product (is_active = false).
 * Preserves historical orders and relational references.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    assertSafeOrigin(request);
    await requireAdmin();

    const { id } = await params;
    const cleanId = id?.trim();

    if (!cleanId) {
      return NextResponse.json(
        { ok: false, error: "Product ID is required" },
        { status: 400 }
      );
    }

    let targetId = cleanId;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId)) {
      const prodBySlug = await findProductBySlug(cleanId, true);
      if (prodBySlug) {
        targetId = prodBySlug.id;
      }
    }

    const success = await deactivateProduct(targetId);

    if (!success) {
      return NextResponse.json(
        { ok: false, error: "Product not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: "Product deactivated successfully",
    });
  } catch (err: unknown) {
    return handleAuthError(err, "Failed to deactivate product");
  }
}
