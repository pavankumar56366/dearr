import { NextRequest, NextResponse } from "next/server";
import { assertSafeOrigin, getSession, handleAuthError } from "@/lib/server/auth";
import { getCartForUser } from "@/lib/server/cart";
import { getCheckoutAttemptById } from "@/lib/server/checkout-attempt";
import { checkRateLimit } from "@/lib/server/settings";
import { getShippingQuote, type ShippingCartItem } from "@/lib/server/shipping-quote";
import { getClientIp, logSecurityEvent } from "@/lib/server/security-log";

/**
 * POST /api/shipping/quote
 * Calculates real-time, server-authoritative shipping quote and COD eligibility.
 */
export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);
  try {
    assertSafeOrigin(request);

    const rl = await checkRateLimit(`shipping_quote:${clientIp}`, 30, 60);
    if (!rl.allowed) {
      logSecurityEvent({
        event: "shipping_quote_rate_limited",
        route: "/api/shipping/quote",
        ip: clientIp,
        statusCode: 429,
      });
      return NextResponse.json(
        { ok: false, error: "Too many shipping quote requests. Please try again in a minute." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Request body must be a JSON object." },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const deliveryPincode = String(payload.deliveryPincode || "").trim().replace(/\D/g, "");
    const paymentMethod = String(payload.paymentMethod || "prepaid").trim().toLowerCase() === "cod" ? "cod" : "prepaid";

    if (!/^[1-9][0-9]{5}$/.test(deliveryPincode)) {
      return NextResponse.json(
        { ok: false, error: "Please enter a valid 6-digit Indian PIN code." },
        { status: 400 }
      );
    }

    let subtotal = 0;
    let totalWeightKg = 0.5;
    let productCodFeeOverride: number | undefined;
    let quoteItems: ShippingCartItem[] | undefined;

    const intentId =
      typeof payload.intentId === "string" && payload.intentId.trim() && payload.intentId.trim().length <= 100
        ? payload.intentId.trim()
        : null;

    // Check if customer is authenticated to compute exact intent or cart totals
    const session = await getSession();
    if (session?.sub && intentId) {
      try {
        const attempt = await getCheckoutAttemptById(intentId);
        if (attempt && attempt.userId === session.sub && Array.isArray(attempt.checkoutData?.items)) {
          const attItems = attempt.checkoutData.items as ShippingCartItem[];
          const attSub = Number(attempt.checkoutData.subtotal || 0);
          const attDisc = Number(attempt.checkoutData.discountAmount || 0);
          subtotal = Math.max(0, attSub - attDisc);
          const itemCount = attItems.reduce((sum: number, it) => sum + Number(it.quantity || 1), 0);
          totalWeightKg = Math.max(0.5, itemCount * 0.3);
          const codFees = attItems
            .map((it) => it.codFee)
            .filter((f: unknown): f is number => typeof f === "number" && !isNaN(f));
          if (codFees.length > 0) {
            productCodFeeOverride = Math.max(...codFees);
          }
          quoteItems = attItems;
        }
      } catch {
        // Fall through cleanly
      }
    } else if (session?.sub) {
      try {
        const cart = await getCartForUser(session.sub);
        if (cart && cart.items.length > 0) {
          subtotal = Math.max(0, cart.totals.subtotal - cart.totals.discount);
          totalWeightKg = Math.max(0.5, cart.itemCount * 0.3);
          quoteItems = cart.items;
        }
      } catch {
        // Fall back to body subtotal if cart retrieval fails
      }
    }

    // Fall back to bounded client-supplied subtotal if guest or cart was empty (estimate only)
    if (
      subtotal === 0 &&
      typeof payload.subtotal === "number" &&
      Number.isFinite(payload.subtotal) &&
      payload.subtotal >= 0 &&
      payload.subtotal <= 10_000_000
    ) {
      subtotal = Number(payload.subtotal);
    }

    const quote = await getShippingQuote({
      deliveryPincode,
      subtotal,
      paymentMethod,
      weightKg: totalWeightKg,
      productCodFeeOverride,
      cartItems: quoteItems,
    });

    if (quote.serviceabilityStatus === "unavailable") {
      return NextResponse.json(
        {
          ok: false,
          code: "SHIPROCKET_UNAVAILABLE",
          retryAfterSeconds: quote.retryAfterSeconds ?? 60,
          error:
            quote.ineligibilityReason ||
            "Unable to verify delivery right now. Please wait a moment and try again after 1 minute.",
          quote,
        },
        { status: 503, headers: { "Retry-After": String(quote.retryAfterSeconds ?? 60) } }
      );
    }

    return NextResponse.json({
      ok: true,
      quote,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AuthError") {
      return handleAuthError(err, "Failed to calculate shipping quote");
    }
    logSecurityEvent({
      event: "shipping_quote_error",
      severity: "error",
      route: "/api/shipping/quote",
      ip: clientIp,
      reason: err instanceof Error ? err.message : "Shipping quote failed",
      statusCode: 400,
    });
    return NextResponse.json(
      { ok: false, error: "Failed to calculate shipping quote" },
      { status: 400 }
    );
  }
}
