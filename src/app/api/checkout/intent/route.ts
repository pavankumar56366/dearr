import { NextRequest } from "next/server";
import {
  requireUser,
  handleAuthError,
  assertSafeOrigin,
  jsonPrivate,
  checkRateLimit,
} from "@/lib/server";
import {
  createBuyNowCheckoutAttempt,
  getCheckoutAttemptById,
  CheckoutAttemptError,
} from "@/lib/server/checkout-attempt";
import { OrderValidationError } from "@/lib/server/order";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/intent
 * Creates an authoritative Buy Now checkout attempt and reserves color variant stock.
 * The customer's ordinary shopping cart is not touched, cleared, or converted.
 */
export async function POST(request: NextRequest) {
  try {
    assertSafeOrigin(request);
    const user = await requireUser();
    const body = await request.json();

    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return jsonPrivate(
        { ok: false, error: "Items array is required for Buy Now" },
        { status: 400 }
      );
    }

    const rateLimit = await checkRateLimit(`checkout_intent:${user.id}`, 20, 60);
    if (!rateLimit.allowed) {
      return jsonPrivate(
        {
          ok: false,
          error: `Too many checkout attempts. Please wait ${rateLimit.retryAfterSeconds}s before trying again.`,
        },
        { status: 429 }
      );
    }

    const attempt = await createBuyNowCheckoutAttempt(user.id, null, body.items);

    return jsonPrivate(
      {
        ok: true,
        intentId: attempt.id,
        attempt: {
          id: attempt.id,
          amount: attempt.amount,
          items: attempt.checkoutData.items,
          subtotal: attempt.checkoutData.subtotal,
          discountAmount: attempt.checkoutData.discountAmount,
          shippingAmount: attempt.checkoutData.shippingAmount,
          expiresAt: attempt.expiresAt,
          isCodEligible: Boolean(attempt.checkoutData?.isCodEligible ?? true),
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    if (err instanceof CheckoutAttemptError || err instanceof OrderValidationError) {
      return jsonPrivate(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    return handleAuthError(err, "Failed to create checkout intent");
  }
}

/**
 * GET /api/checkout/intent?intentId=...
 * Fetches the active Buy Now checkout intent for display on the checkout page.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const intentId = url.searchParams.get("intentId");

    if (!intentId) {
      return jsonPrivate(
        { ok: false, error: "intentId query parameter is required" },
        { status: 400 }
      );
    }

    const attempt = await getCheckoutAttemptById(intentId);
    if (!attempt || attempt.userId !== user.id) {
      return jsonPrivate(
        { ok: false, error: "Checkout session not found" },
        { status: 404 }
      );
    }

    if (attempt.status !== "pending" || new Date(attempt.expiresAt) <= new Date()) {
      return jsonPrivate(
        {
          ok: false,
          error: "Checkout session has expired. Please select your items again.",
          isExpired: true,
        },
        { status: 410 }
      );
    }

    return jsonPrivate({
      ok: true,
      intent: {
        id: attempt.id,
        items: attempt.checkoutData.items || [],
        subtotal: attempt.checkoutData.subtotal || attempt.amount,
        discountAmount: attempt.checkoutData.discountAmount || 0,
        shippingAmount: attempt.checkoutData.shippingAmount || 0,
        totalAmount: attempt.amount,
        currency: attempt.currency,
        expiresAt: attempt.expiresAt,
        isCodEligible: Boolean(attempt.checkoutData?.isCodEligible ?? true),
      },
    });
  } catch (err) {
    return handleAuthError(err, "Failed to fetch checkout intent");
  }
}
