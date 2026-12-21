import { NextRequest, NextResponse } from "next/server";
import {
  isShiprocketConfigured,
  isShiprocketEnabled,
  checkCourierServiceability,
  parseEstimatedDeliveryDays,
  SHIPROCKET_UNAVAILABLE_MESSAGE,
} from "@/lib/server/shiprocket";
import { getStoreSettings } from "@/lib/server/settings";
import { getClientIp, logSecurityEvent } from "@/lib/server/security-log";

interface ServiceabilityResponseData {
  ok: true;
  serviceable: boolean;
  deliveryPincode: string;
  estimatedDeliveryDays?: number;
  estimatedDeliveryDate?: string;
  estimatedDeliveryText?: string;
  courierName?: string;
  recommendedCourier?: string;
  codAvailable?: boolean;
  message?: string;
}

interface CacheEntry {
  timestamp: number;
  ttlMs: number;
  data: ServiceabilityResponseData;
}

const SERVICEABILITY_CACHE = new Map<string, CacheEntry>();
const POSITIVE_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes for verified deliverable pincodes
const NEGATIVE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes for unserviceable pincodes
const MAX_CACHE_ENTRIES = 1000;

function getCachedServiceability(key: string): ServiceabilityResponseData | null {
  const entry = SERVICEABILITY_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > entry.ttlMs) {
    SERVICEABILITY_CACHE.delete(key);
    return null;
  }
  return entry.data;
}

function setCachedServiceability(
  key: string,
  data: ServiceabilityResponseData,
  ttlMs: number
): void {
  if (SERVICEABILITY_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = SERVICEABILITY_CACHE.keys().next().value;
    if (oldestKey) SERVICEABILITY_CACHE.delete(oldestKey);
  }
  SERVICEABILITY_CACHE.set(key, { timestamp: Date.now(), ttlMs, data });
}

// Bounded in-memory per-IP rate limiting: 60 requests per minute
const ipRateLimitMap = new Map<string, { count: number; resetAt: number }>();
const IP_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const IP_RATE_LIMIT_MAX = 60;
const MAX_RATE_LIMIT_ENTRIES = 2000;

function checkIpRateLimit(ip: string): boolean {
  const now = Date.now();
  if (ipRateLimitMap.size >= MAX_RATE_LIMIT_ENTRIES) {
    for (const [key, entry] of ipRateLimitMap.entries()) {
      if (now > entry.resetAt) {
        ipRateLimitMap.delete(key);
      }
    }
    if (ipRateLimitMap.size >= MAX_RATE_LIMIT_ENTRIES) {
      const oldestKey = ipRateLimitMap.keys().next().value;
      if (oldestKey) ipRateLimitMap.delete(oldestKey);
    }
  }
  const record = ipRateLimitMap.get(ip);
  if (!record || now > record.resetAt) {
    ipRateLimitMap.set(ip, { count: 1, resetAt: now + IP_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (record.count >= IP_RATE_LIMIT_MAX) {
    return false;
  }
  record.count++;
  return true;
}

function shiprocketUnavailableResponse(deliveryPincode: string) {
  return NextResponse.json(
    {
      ok: false,
      code: "SHIPROCKET_UNAVAILABLE",
      retryAfterSeconds: 60,
      deliveryPincode,
      error: SHIPROCKET_UNAVAILABLE_MESSAGE,
    },
    { status: 503, headers: { "Retry-After": "60" } }
  );
}

/**
 * GET /api/shipping/serviceability
 * Checks real delivery serviceability and estimated delivery days via Shiprocket.
 *
 * Security & Reliability Guarantees:
 * - Per-IP rate limiting (60 req/min)
 * - Strict 6-digit Indian PIN code validation (/^[1-9][0-9]{5}$/)
 * - Caches ONLY real Shiprocket results (never outages or unconfigured states)
 * - Fails closed with HTTP 503 + Retry-After: 60 when Shiprocket is down/unavailable
 * - NEVER leaks base courier rate, markup, or internal freight accounting
 */
export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const { searchParams } = new URL(request.url);
  const deliveryPincode = (searchParams.get("pincode") || "").trim().replace(/\D/g, "");

  try {
    // 1. Per-IP Rate Limiting
    if (!checkIpRateLimit(ip)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Too many serviceability requests. Please try again in a minute.",
        },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const rawWeight = Number.parseFloat(searchParams.get("weight") || "0.5");
    const weightKg = Number.isFinite(rawWeight) ? Math.min(50, Math.max(0.05, rawWeight)) : 0.5;
    const isCod = searchParams.get("cod") === "true";
    const rawDeclared = Number.parseFloat(searchParams.get("declared_value") || "0");
    const declaredValue =
      Number.isFinite(rawDeclared) && rawDeclared > 0 && rawDeclared <= 10_000_000
        ? rawDeclared
        : undefined;

    // 2. Strict 6-digit Indian PIN code format validation
    if (!/^[1-9][0-9]{5}$/.test(deliveryPincode)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Invalid delivery pincode. Please enter a valid 6-digit Indian PIN code.",
        },
        { status: 400 }
      );
    }

    // 3. Cache lookup (only real Shiprocket results are cached)
    const cacheKey = `${deliveryPincode}:${isCod ? 1 : 0}:${weightKg.toFixed(2)}`;
    const cached = getCachedServiceability(cacheKey);
    if (cached) {
      return NextResponse.json({
        ...cached,
        cached: true,
      });
    }

    // 4. Fail closed if Shiprocket integration is not configured or disabled
    if (!isShiprocketConfigured() || !isShiprocketEnabled()) {
      return shiprocketUnavailableResponse(deliveryPincode);
    }

    // Default warehouse/store origin pincode (env first, then store settings, then default)
    let pickupPincode = (
      process.env.SHIPROCKET_PICKUP_PINCODE ||
      process.env.DEFAULT_STORE_PINCODE ||
      ""
    ).trim();
    if (!pickupPincode) {
      try {
        const settings = await getStoreSettings();
        pickupPincode = (settings.postalCode || "").trim();
      } catch {
        // Fall through to default warehouse pincode
      }
    }
    if (!/^[1-9][0-9]{5}$/.test(pickupPincode)) {
      pickupPincode = "560001";
    }

    // 5. Live Shiprocket check
    const result = await checkCourierServiceability({
      pickupPincode,
      deliveryPincode,
      weightKg,
      cod: isCod,
      declaredValue,
    });

    if (!result.isServiceable || result.availableCouriers.length === 0) {
      const unserviceableData: ServiceabilityResponseData = {
        ok: true,
        serviceable: false,
        deliveryPincode,
        message: "Delivery is currently not available to this PIN code.",
      };
      setCachedServiceability(cacheKey, unserviceableData, NEGATIVE_CACHE_TTL_MS);
      return NextResponse.json(unserviceableData);
    }

    const primaryCourier =
      (result.recommendedCourierId
        ? result.availableCouriers.find(
            (c) => c.courier_company_id === result.recommendedCourierId
          )
        : undefined) || result.availableCouriers[0];

    const estimatedDays = parseEstimatedDeliveryDays(
      primaryCourier?.estimated_delivery_days,
      primaryCourier?.etd
    );
    const estimatedDeliveryDate =
      typeof primaryCourier?.etd === "string" && primaryCourier.etd.trim()
        ? primaryCourier.etd.trim()
        : undefined;
    const courierName =
      result.recommendedCourierName ||
      primaryCourier?.courier_name ||
      "Courier Partner";

    const estimatedDeliveryText = estimatedDays
      ? estimatedDeliveryDate
        ? `${estimatedDays} ${estimatedDays === 1 ? "day" : "days"} (Est. ${estimatedDeliveryDate})`
        : `${estimatedDays} ${estimatedDays === 1 ? "day" : "days"}`
      : estimatedDeliveryDate;

    const codAvailable = result.availableCouriers.some((c) => c.cod === 1);

    const responseData: ServiceabilityResponseData = {
      ok: true,
      serviceable: true,
      deliveryPincode,
      ...(estimatedDays !== undefined ? { estimatedDeliveryDays: estimatedDays } : {}),
      ...(estimatedDeliveryDate ? { estimatedDeliveryDate } : {}),
      ...(estimatedDeliveryText ? { estimatedDeliveryText } : {}),
      courierName,
      recommendedCourier: courierName,
      codAvailable,
    };

    setCachedServiceability(cacheKey, responseData, POSITIVE_CACHE_TTL_MS);
    return NextResponse.json(responseData);
  } catch (err: unknown) {
    logSecurityEvent({
      event: "shiprocket_serviceability_unavailable",
      severity: "warn",
      route: "/api/shipping/serviceability",
      ip,
      reason: err instanceof Error ? err.message : "Shiprocket serviceability error",
      statusCode: 503,
    });
    return shiprocketUnavailableResponse(deliveryPincode);
  }
}
