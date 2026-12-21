import { NextRequest, NextResponse } from "next/server";
import {
  requireUser,
  handleAuthError,
  assertSafeOrigin,
  withPrivateCacheHeaders,
  checkRateLimit,
} from "@/lib/server";
import { query } from "@/lib/server/db";
import {
  createOrderFromCart,
  createOrderFromBuyNow,
  listCustomerOrders,
  OrderValidationError,
} from "@/lib/server/order";
import {
  createCheckoutAttemptFromCart,
  createBuyNowCheckoutAttempt,
  repriceAndSyncCheckoutAttempt,
  evaluateBuyNowOrderPreview,
  releaseCheckoutAttemptReservations,
  getCheckoutAttemptById,
  CheckoutAttemptError,
} from "@/lib/server/checkout-attempt";
import { getCustomerAddressById, createCustomerAddress } from "@/lib/server/address";
import { getStoreSettings } from "@/lib/server/settings";
import { getShippingQuote } from "@/lib/server/shipping-quote";

export const dynamic = "force-dynamic";

/**
 * POST /api/orders — Initiates checkout from customer's active cart.
 *
 * For online prepaid orders (default), creates and persists an authoritative
 * `checkout_attempts` record with 30-minute expiry and 30-day retention.
 * Ordinary pending rows are NEVER written to `orders` before payment capture.
 *
 * Body: { shippingFullName?, shippingPhone?, shippingAddressLine1?, shippingAddressLine2?,
 *         shippingCity?, shippingState?, shippingPostalCode?, shippingCountry?,
 *         addressId?, saveAddress?, mode? }
 */
export async function POST(request: NextRequest) {
  try {
    assertSafeOrigin(request);
    const user = await requireUser();
    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Request body must be a valid JSON object." },
        { status: 400 }
      );
    }

    let shippingData = {
      shippingFullName: body.shippingFullName,
      shippingPhone: body.shippingPhone,
      shippingAddressLine1: body.shippingAddressLine1,
      shippingAddressLine2: body.shippingAddressLine2 || null,
      shippingCity: body.shippingCity,
      shippingState: body.shippingState,
      shippingPostalCode: body.shippingPostalCode,
      shippingCountry: body.shippingCountry || "India",
    };

    if (body.addressId) {
      const savedAddr = await getCustomerAddressById(user.id, String(body.addressId).trim());
      if (!savedAddr) {
        return NextResponse.json(
          { ok: false, error: "The selected delivery address was not found or is unauthorized." },
          { status: 403 }
        );
      }
      shippingData = {
        shippingFullName: savedAddr.fullName,
        shippingPhone: savedAddr.phone,
        shippingAddressLine1: savedAddr.addressLine1,
        shippingAddressLine2: savedAddr.addressLine2,
        shippingCity: savedAddr.city,
        shippingState: savedAddr.state,
        shippingPostalCode: savedAddr.postalCode,
        shippingCountry: savedAddr.country || "India",
      };
    } else if (body.saveAddress && shippingData.shippingAddressLine1 && shippingData.shippingCity) {
      try {
        await createCustomerAddress(user.id, {
          label: "Delivery Address",
          fullName: shippingData.shippingFullName,
          phone: shippingData.shippingPhone,
          addressLine1: shippingData.shippingAddressLine1,
          addressLine2: shippingData.shippingAddressLine2,
          city: shippingData.shippingCity,
          state: shippingData.shippingState,
          postalCode: shippingData.shippingPostalCode,
          country: shippingData.shippingCountry,
        });
      } catch (err) {
        console.warn("[ORDERS_SAVE_ADDRESS_OPTIONAL_FAILED]", err);
      }
    }

    // Direct placed order / COD policy enforcement:
    // 1. Customer-supplied mode: "direct" must never bypass standard online checkout.
    if (body.mode === "direct") {
      return NextResponse.json(
        { ok: false, error: "Direct order mode is not permitted. Please complete standard online checkout." },
        { status: 400 }
      );
    }

    const orderRateLimit = await checkRateLimit(`order_create:${user.id}`, 20, 60);
    if (!orderRateLimit.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: `Too many order requests. Please wait ${orderRateLimit.retryAfterSeconds}s before trying again.`,
        },
        { status: 429 }
      );
    }

    // 2. Cash on Delivery is strictly rejected unless explicitly enabled in trusted server-side store_settings
    // AND all items in the order/cart are COD-eligible.
    if (body.paymentMethod === "cod") {
      const storeSettings = await getStoreSettings();
      if (!storeSettings.codEnabled) {
        return NextResponse.json(
          { ok: false, error: "Cash on Delivery is disabled. Please complete checkout using online payment." },
          { status: 400 }
        );
      }

      // Check if this is Buy Now vs Cart (isolated from active cart!)
      const isBuyNow = Boolean(body.isBuyNow || body.intentId);
      if (isBuyNow) {
        const targetAttemptId = body.intentId || body.attemptId || null;
        let buyNowItems = Array.isArray(body.items) ? body.items : [];

        if (targetAttemptId) {
          const existingAttempt = await getCheckoutAttemptById(targetAttemptId);
          if (!existingAttempt || existingAttempt.userId !== user.id) {
            return NextResponse.json(
              { ok: false, error: "Buy Now checkout session was not found or has expired." },
              { status: 404 }
            );
          }
          if (existingAttempt.status === "converted") {
            return NextResponse.json(
              { ok: false, error: "This checkout has already been completed." },
              { status: 409 }
            );
          }
          if (buyNowItems.length === 0 && Array.isArray(existingAttempt.checkoutData?.items)) {
            buyNowItems = existingAttempt.checkoutData.items.map((it: any) => ({
              productId: it.productId,
              colorId: it.colorId || null,
              variantId: it.variantId || null,
              quantity: Number(it.quantity || 1),
            }));
          }
        }

        if (buyNowItems.length === 0) {
          return NextResponse.json(
            { ok: false, error: "At least one item is required for Buy Now checkout." },
            { status: 400 }
          );
        }

        const preview = await evaluateBuyNowOrderPreview(buyNowItems);
        if (!preview.isCodEligible) {
          return NextResponse.json(
            {
              ok: false,
              error: "One or more items in your order are not eligible for Cash on Delivery. Online payment is required.",
            },
            { status: 400 }
          );
        }

        const shippingQuote = await getShippingQuote({
          deliveryPincode: shippingData.shippingPostalCode,
          subtotal: preview.netSubtotal,
          paymentMethod: "cod",
          weightKg: preview.totalWeightKg,
          productCodFeeOverride: preview.highestCodFee,
          cartItems: preview.preparedItems,
        });

        if (!shippingQuote.serviceable) {
          const isUnavailable = shippingQuote.serviceabilityStatus === "unavailable";
          return NextResponse.json(
            {
              ok: false,
              ...(isUnavailable
                ? {
                    code: "SHIPROCKET_UNAVAILABLE",
                    retryAfterSeconds: shippingQuote.retryAfterSeconds ?? 60,
                  }
                : {}),
              error: isUnavailable
                ? shippingQuote.ineligibilityReason ||
                  "Unable to verify delivery right now. Please wait a moment and try again after 1 minute."
                : "The delivery pincode is not serviceable by courier. Please change your delivery address.",
            },
            {
              status: isUnavailable ? 503 : 400,
              ...(isUnavailable
                ? { headers: { "Retry-After": String(shippingQuote.retryAfterSeconds ?? 60) } }
                : {}),
            }
          );
        }

        if (!shippingQuote.isCodEligible) {
          return NextResponse.json(
            {
              ok: false,
              error:
                shippingQuote.ineligibilityReason ||
                "Cash on Delivery is not available for this delivery pincode or order value. Online payment is required.",
            },
            { status: 400 }
          );
        }

        const finalOrderTotal =
          Math.round((preview.netSubtotal + shippingQuote.finalCustomerShippingFee) * 100) / 100;
        if (storeSettings.codMaxOrderValue && preview.netSubtotal > storeSettings.codMaxOrderValue) {
          return NextResponse.json(
            {
              ok: false,
              error: `Order subtotal of ₹${preview.netSubtotal} exceeds the maximum Cash on Delivery limit of ₹${storeSettings.codMaxOrderValue}. Online payment is required.`,
            },
            { status: 400 }
          );
        }

        if (body.expectedShippingFee !== undefined && body.expectedShippingFee !== null) {
          if (Number(body.expectedShippingFee) !== shippingQuote.finalCustomerShippingFee) {
            console.error(
              `[API /orders 409 BuyNow] body.expectedShippingFee=${body.expectedShippingFee} vs shippingQuote=${shippingQuote.finalCustomerShippingFee}`
            );
            return NextResponse.json(
              {
                ok: false,
                code: "SHIPPING_PRICE_CHANGED",
                error: "shipping price changed",
                message:
                  "Shipping fee has changed since you reviewed your order. Please review the updated total and confirm.",
                newShippingFee: shippingQuote.finalCustomerShippingFee,
                newTotal: finalOrderTotal,
                quote: shippingQuote,
              },
              { status: 409 }
            );
          }
        }

        const order = await createOrderFromBuyNow(
          user.id,
          { ...shippingData, paymentMethod: "Cash on Delivery" },
          buyNowItems,
          { paymentMethod: "Cash on Delivery", attemptId: targetAttemptId }
        );

        return NextResponse.json({ ok: true, order }, { status: 201 });
      } else {
        // Cart Checkout: query user's active cart joined with products to verify COD eligibility
        const activeItems = await query<any[]>(
          `SELECT p.id, p.name, p.cod_enabled, p.cod_fee, ci.quantity, COALESCE(pv.price, p.price) as unit_price
           FROM cart_items ci
           INNER JOIN carts c ON ci.cart_id = c.id
           INNER JOIN products p ON ci.product_id = p.id
           LEFT JOIN product_variants pv ON ci.variant_id = pv.id
           WHERE c.user_id = ? AND c.status = 'active'`,
          [user.id]
        );

        if (!activeItems || activeItems.length === 0) {
          return NextResponse.json(
            { ok: false, error: "Your cart is empty. Please add items before checking out." },
            { status: 400 }
          );
        }

        const hasIneligibleProduct = activeItems.some(
          (p) => p.cod_enabled === 0 || p.cod_enabled === false
        );
        if (hasIneligibleProduct) {
          return NextResponse.json(
            {
              ok: false,
              error: "One or more items in your cart are not eligible for Cash on Delivery. Online payment is required.",
            },
            { status: 400 }
          );
        }

        const cartSubtotal = activeItems.reduce(
          (sum, it) => sum + Number(it.unit_price || 0) * Number(it.quantity || 1),
          0
        );
        const codFees = activeItems
          .map((p) => p.cod_fee)
          .filter((f) => f != null)
          .map((f) => Number(f));
        const highestCodFee = codFees.length > 0 ? Math.max(...codFees) : undefined;

        const shippingQuote = await getShippingQuote({
          deliveryPincode: shippingData.shippingPostalCode,
          subtotal: cartSubtotal,
          paymentMethod: "cod",
          productCodFeeOverride: highestCodFee,
        });

        if (!shippingQuote.serviceable) {
          const isUnavailable = shippingQuote.serviceabilityStatus === "unavailable";
          return NextResponse.json(
            {
              ok: false,
              ...(isUnavailable
                ? {
                    code: "SHIPROCKET_UNAVAILABLE",
                    retryAfterSeconds: shippingQuote.retryAfterSeconds ?? 60,
                  }
                : {}),
              error: isUnavailable
                ? shippingQuote.ineligibilityReason ||
                  "Unable to verify delivery right now. Please wait a moment and try again after 1 minute."
                : "The delivery pincode is not serviceable by courier. Please change your delivery address.",
            },
            {
              status: isUnavailable ? 503 : 400,
              ...(isUnavailable
                ? { headers: { "Retry-After": String(shippingQuote.retryAfterSeconds ?? 60) } }
                : {}),
            }
          );
        }

        if (!shippingQuote.isCodEligible) {
          return NextResponse.json(
            {
              ok: false,
              error:
                shippingQuote.ineligibilityReason ||
                "Cash on Delivery is not available for this delivery pincode or order value. Online payment is required.",
            },
            { status: 400 }
          );
        }

        const finalOrderTotal = cartSubtotal + shippingQuote.finalCustomerShippingFee;
        if (storeSettings.codMaxOrderValue && finalOrderTotal > storeSettings.codMaxOrderValue) {
          return NextResponse.json(
            {
              ok: false,
              error: `Order total of ₹${finalOrderTotal} exceeds the maximum Cash on Delivery limit of ₹${storeSettings.codMaxOrderValue}. Online payment is required.`,
            },
            { status: 400 }
          );
        }

        if (body.expectedShippingFee !== undefined && body.expectedShippingFee !== null) {
          if (Number(body.expectedShippingFee) !== shippingQuote.finalCustomerShippingFee) {
            console.error(`[API /orders 409 Cart] body.expectedShippingFee=${body.expectedShippingFee} (${typeof body.expectedShippingFee}) vs shippingQuote=${shippingQuote.finalCustomerShippingFee}`);
            return NextResponse.json(
              {
                ok: false,
                code: "SHIPPING_PRICE_CHANGED",
                error: "shipping price changed",
                message: "Shipping fee has changed since you reviewed your cart. Please review the updated total and confirm.",
                newShippingFee: shippingQuote.finalCustomerShippingFee,
                newTotal: finalOrderTotal,
                quote: shippingQuote,
              },
              { status: 409 }
            );
          }
        }

        const order = await createOrderFromCart(
          user.id,
          { ...shippingData, paymentMethod: "Cash on Delivery" },
          { paymentMethod: "Cash on Delivery" }
        );
        return NextResponse.json(
          { ok: true, order },
          { status: 201 }
        );
      }
    }

    // Standard Online Prepaid Flow: Create or reuse checkout attempt with live server pricing & shipping.
    let attempt;
    const targetAttemptId = body.intentId || body.attemptId;
    const isExplicitBuyNow = Boolean(body.isBuyNow || body.intentId);

    if (targetAttemptId) {
      attempt = await repriceAndSyncCheckoutAttempt(targetAttemptId, user.id, shippingData);
      if (!attempt) {
        await releaseCheckoutAttemptReservations(targetAttemptId).catch(() => {});
      }
    }

    if (!attempt && isExplicitBuyNow) {
      if (Array.isArray(body.items) && body.items.length > 0) {
        attempt = await createBuyNowCheckoutAttempt(user.id, shippingData, body.items);
      } else {
        return NextResponse.json(
          { ok: false, error: "Buy Now checkout session expired. Please return to the product page and try again." },
          { status: 410 }
        );
      }
    } else if (!attempt) {
      attempt = await createCheckoutAttemptFromCart(user.id, shippingData);
    }

    // 409 Check for Prepaid Online Checkout: never silently charge a different shipping amount
    if (body.expectedShippingFee !== undefined && body.expectedShippingFee !== null) {
      const attemptShipping = Number(attempt.checkoutData?.shippingAmount || 0);
      if (Number(body.expectedShippingFee) !== attemptShipping) {
        console.error(`[API /orders 409 PrepaidAttempt] body.expectedShippingFee=${body.expectedShippingFee} (${typeof body.expectedShippingFee}) vs attemptShipping=${attemptShipping}`);
        return NextResponse.json(
          {
            ok: false,
            code: "SHIPPING_PRICE_CHANGED",
            error: "shipping price changed",
            message: "Shipping fee has changed since you reviewed your checkout. Please review the updated total and confirm.",
            newShippingFee: attemptShipping,
            newTotal: attempt.amount,
          },
          { status: 409 }
        );
      }
    }

    return NextResponse.json(
      {
        ok: true,
        attemptId: attempt.id,
        isAttempt: true,
        order: {
          id: attempt.id,
          orderNumber: `ATT-${attempt.id.slice(0, 8).toUpperCase()}`,
          userId: attempt.userId,
          status: "pending",
          paymentStatus: "pending",
          subtotal: attempt.checkoutData.subtotal,
          discountAmount: attempt.checkoutData.discountAmount,
          shippingAmount: attempt.checkoutData.shippingAmount,
          totalAmount: attempt.amount,
          currency: attempt.currency,
          isAttempt: true,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof OrderValidationError || err instanceof CheckoutAttemptError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    return handleAuthError(err, "Failed to create order");
  }
}

/**
 * GET /api/orders — List the authenticated customer's orders.
 *
 * Excludes abandoned online checkout attempts by default.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);

    const parsedPage = Number.parseInt(url.searchParams.get("page") || "1", 10);
    const parsedLimit = Number.parseInt(url.searchParams.get("limit") || "20", 10);
    const result = await listCustomerOrders(user.id, {
      status: (url.searchParams.get("status") as any) || undefined,
      paymentStatus: (url.searchParams.get("paymentStatus") as any) || undefined,
      page: Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1,
      limit: Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 20,
      placedOnly: true, // Only show valid placed orders
    });

    return withPrivateCacheHeaders(NextResponse.json({ ok: true, ...result }));
  } catch (err) {
    if (err instanceof OrderValidationError || err instanceof CheckoutAttemptError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    return handleAuthError(err, "Failed to fetch orders");
  }
}
