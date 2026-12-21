import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, handleAuthError, assertSafeOrigin, jsonPrivate } from "@/lib/server";
import {
  getCustomerAddressById,
  updateCustomerAddress,
  deleteCustomerAddress,
} from "@/lib/server/address";
import { deliveryAddressSchema } from "@/lib/checkout-validation";
import { logSecurityEvent } from "@/lib/server/security-log";

const patchAddressSchema = deliveryAddressSchema.partial().extend({
  label: z.string().trim().max(60).nullable().optional(),
  addressLine1: z.string().trim().min(5).max(255).optional(),
  addressLine2: z.string().trim().max(255).nullable().optional(),
  city: z.string().trim().min(2).max(100).optional(),
  state: z.string().trim().min(2).max(100).optional(),
  country: z.string().trim().min(2).max(100).optional(),
  isDefault: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let session;
  try {
    assertSafeOrigin(req);
    session = await requireUser();
  } catch (err) {
    return handleAuthError(err);
  }

  const { id } = await params;
  const addressId = id?.trim();

  if (!addressId || addressId.length > 100) {
    return jsonPrivate(
      { ok: false, error: "Valid Address ID is required" },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonPrivate(
      { ok: false, error: "Invalid JSON request payload" },
      { status: 400 }
    );
  }

  const parsed = patchAddressSchema.safeParse(body);
  if (!parsed.success) {
    return jsonPrivate(
      { ok: false, error: parsed.error.issues[0]?.message || "Invalid address update payload" },
      { status: 400 }
    );
  }

  try {
    const existing = await getCustomerAddressById(session.id, addressId);
    if (!existing) {
      return jsonPrivate(
        { ok: false, error: "Address not found or unauthorized" },
        { status: 404 }
      );
    }

    const updated = await updateCustomerAddress(session.id, addressId, {
      label: parsed.data.label !== undefined ? (parsed.data.label ? parsed.data.label.trim() : null) : undefined,
      fullName: parsed.data.fullName,
      phone: parsed.data.phone,
      addressLine1: parsed.data.addressLine1,
      addressLine2: parsed.data.addressLine2 !== undefined ? (parsed.data.addressLine2 || null) : undefined,
      city: parsed.data.city,
      state: parsed.data.state,
      postalCode: parsed.data.postalCode,
      country: parsed.data.country,
      isDefault: parsed.data.isDefault,
    });

    return jsonPrivate({ ok: true, address: updated });
  } catch (error: unknown) {
    logSecurityEvent({
      event: "address_update_error",
      severity: "error",
      route: "/api/customer/addresses/[id]",
      userId: session.id,
      reason: error instanceof Error ? error.message : "Failed to update address",
      statusCode: 500,
    });
    return jsonPrivate(
      { ok: false, error: "Failed to update address" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let session;
  try {
    assertSafeOrigin(req);
    session = await requireUser();
  } catch (err) {
    return handleAuthError(err);
  }

  const { id } = await params;
  const addressId = id?.trim();

  if (!addressId) {
    return jsonPrivate(
      { ok: false, error: "Address ID is required" },
      { status: 400 }
    );
  }

  try {
    const existing = await getCustomerAddressById(session.id, addressId);
    if (!existing) {
      return jsonPrivate(
        { ok: false, error: "Address not found or unauthorized" },
        { status: 404 }
      );
    }

    const success = await deleteCustomerAddress(session.id, addressId);
    return jsonPrivate({ ok: success });
  } catch (error: any) {
    console.error("[API_ADDRESSES_DELETE_ERROR]", error?.message || error);
    return jsonPrivate(
      { ok: false, error: "Failed to delete address" },
      { status: 500 }
    );
  }
}
