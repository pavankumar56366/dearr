import assert from "node:assert/strict";
import Module from "node:module";
import { NextRequest } from "next/server";

// Mock 'server-only' and store settings for isolated unit tests (zero DB / external network calls)
const origRequire = (Module.prototype as unknown as { require: (id: string) => unknown }).require;
(Module.prototype as unknown as { require: (id: string) => unknown }).require = function (id: string) {
  if (id === "server-only") return {};
  if (id === "@/lib/server/settings" || id.endsWith("/lib/server/settings")) {
    return {
      getStoreSettings: async () => ({
        storeName: "Dearr Test",
        postalCode: "560001",
        freeShippingThreshold: 499,
        defaultPackageWeightKg: 0.5,
        courierStrategy: "recommended",
        shippingMarkupType: "fixed",
        shippingMarkupValue: 10,
        shippingMarkupCap: 100,
        fallbackShippingFee: 50,
        codEnabled: true,
        codMinimumFee: 50,
        codMaxOrderValue: 1500,
      }),
    };
  }
  return origRequire.call(this, id);
};

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}:`, err instanceof Error ? err.message : err);
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function run() {
  console.log("=== Dearr Shiprocket Pincode Serviceability — Unit Tests ===\n");

  const origFetch = globalThis.fetch;
  const origEnv = {
    SHIPROCKET_ENABLED: process.env.SHIPROCKET_ENABLED,
    SHIPROCKET_EMAIL: process.env.SHIPROCKET_EMAIL,
    SHIPROCKET_PASSWORD: process.env.SHIPROCKET_PASSWORD,
    SHIPROCKET_PICKUP_PINCODE: process.env.SHIPROCKET_PICKUP_PINCODE,
  };

  const restoreEnv = () => {
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };

  const { deliveryAddressSchema } = await import("../src/lib/checkout-validation");
  const shiprocket = await import("../src/lib/server/shiprocket");
  const shippingQuote = await import("../src/lib/server/shipping-quote");
  const serviceabilityRoute = await import("../src/app/api/shipping/serviceability/route");

  const enableMockShiprocket = () => {
    process.env.SHIPROCKET_ENABLED = "true";
    process.env.SHIPROCKET_EMAIL = "test@example.com";
    process.env.SHIPROCKET_PASSWORD = "test-password";
    process.env.SHIPROCKET_PICKUP_PINCODE = "560001";
    shiprocket.setShiprocketMockTokenForTesting("mock-jwt-token", 24);
  };

  try {
    // 1. Validation regex
    await test("deliveryAddressSchema rejects PIN starting with 0 and invalid lengths", () => {
      for (const bad of ["000000", "012345", "12345", "1234567", "abcdef", ""]) {
        const res = deliveryAddressSchema.shape.postalCode.safeParse(bad);
        assert.equal(res.success, false, `Expected '${bad}' to be rejected`);
      }
      for (const good of ["560038", "110001", "523001"]) {
        const res = deliveryAddressSchema.shape.postalCode.safeParse(good);
        assert.equal(res.success, true, `Expected '${good}' to be accepted`);
      }
    });

    // 2. Estimated delivery days parsing
    await test("parseEstimatedDeliveryDays handles numeric, string, range, ETD date, and missing values", () => {
      const fixedNow = Date.parse("2026-12-21T00:00:00Z");
      assert.equal(shiprocket.parseEstimatedDeliveryDays(4, null, fixedNow), 4);
      assert.equal(shiprocket.parseEstimatedDeliveryDays("3", null, fixedNow), 3);
      assert.equal(shiprocket.parseEstimatedDeliveryDays("3-5", null, fixedNow), 5);
      assert.equal(shiprocket.parseEstimatedDeliveryDays(undefined, "2026-12-25", fixedNow), 4);
      assert.equal(shiprocket.parseEstimatedDeliveryDays(undefined, undefined, fixedNow), undefined);
      assert.equal(shiprocket.parseEstimatedDeliveryDays(0, "invalid-date", fixedNow), undefined);
    });

    // 3. Unserviceable vs server-error classifier
    await test("isShiprocketUnserviceableError distinguishes invalid postcode from server outages", () => {
      assert.equal(
        shiprocket.isShiprocketUnserviceableError(
          new shiprocket.ShiprocketError("Shiprocket API error (422): The delivery postcode is invalid.", 422, {
            message: "The delivery postcode is invalid.",
          })
        ),
        true
      );
      assert.equal(
        shiprocket.isShiprocketUnserviceableError(
          new shiprocket.ShiprocketError("No courier available for delivery postcode", 404, {
            message: "Delivery postcode not serviceable",
          })
        ),
        true
      );
      assert.equal(
        shiprocket.isShiprocketUnserviceableError(
          new shiprocket.ShiprocketError("Route not found", 404, { message: "Not found" })
        ),
        false
      );
      assert.equal(
        shiprocket.isShiprocketUnserviceableError(new shiprocket.ShiprocketError("Server Error", 500)),
        false
      );
      assert.equal(
        shiprocket.isShiprocketUnserviceableError(new shiprocket.ShiprocketError("Service Unavailable", 503)),
        false
      );
      assert.equal(
        shiprocket.isShiprocketUnserviceableError(new shiprocket.ShiprocketError("Too Many Requests", 429)),
        false
      );
      assert.equal(
        shiprocket.isShiprocketUnserviceableError(new shiprocket.ShiprocketError("Unauthorized", 401)),
        false
      );
    });

    // 4. checkCourierServiceability
    await test("checkCourierServiceability filters blocked couriers and honors recommended_courier_company_id", async () => {
      enableMockShiprocket();
      globalThis.fetch = async () =>
        jsonResponse({
          status: 200,
          data: {
            recommended_courier_company_id: 22,
            available_courier_companies: [
              { courier_company_id: 10, courier_name: "BlockedX", rate: 40, etd: "2026-12-23", estimated_delivery_days: "2", cod: 1, blocked: 1 },
              { courier_company_id: 11, courier_name: "StandardY", rate: 55, etd: "2026-12-26", estimated_delivery_days: "5", cod: 1 },
              { courier_company_id: 22, courier_name: "BlueDart Air", rate: 75, etd: "2026-12-24", estimated_delivery_days: "3", cod: 1 },
            ],
          },
        });

      const res = await shiprocket.checkCourierServiceability({
        pickupPincode: "560001",
        deliveryPincode: "560038",
        weightKg: 0.5,
      });
      assert.equal(res.isServiceable, true);
      assert.equal(res.availableCouriers.length, 2);
      assert.equal(res.recommendedCourierName, "BlueDart Air");
      assert.equal(res.recommendedCourierId, 22);
    });

    await test("checkCourierServiceability treats HTTP 422 invalid postcode as unserviceable (does not throw)", async () => {
      enableMockShiprocket();
      globalThis.fetch = async () =>
        jsonResponse({ message: "The delivery postcode is invalid.", status_code: 422 }, 422);

      const res = await shiprocket.checkCourierServiceability({
        pickupPincode: "560001",
        deliveryPincode: "999999",
        weightKg: 0.5,
      });
      assert.equal(res.isServiceable, false);
      assert.equal(res.availableCouriers.length, 0);
    });

    await test("checkCourierServiceability throws on HTTP 503 outage", async () => {
      enableMockShiprocket();
      globalThis.fetch = async () => jsonResponse({ message: "Bad Gateway" }, 503);

      await assert.rejects(
        () =>
          shiprocket.checkCourierServiceability({
            pickupPincode: "560001",
            deliveryPincode: "560038",
            weightKg: 0.5,
          }),
        /Shiprocket API error \(503\)/
      );
    });

    // 5. getShippingQuote behavior
    await test("getShippingQuote fails closed as unavailable when Shiprocket is disabled", async () => {
      shippingQuote.clearShippingQuoteCacheForTesting();
      process.env.SHIPROCKET_ENABLED = "false";
      delete process.env.SHIPROCKET_EMAIL;
      delete process.env.SHIPROCKET_PASSWORD;

      const quote = await shippingQuote.getShippingQuote({
        deliveryPincode: "560038",
        subtotal: 1200,
        paymentMethod: "prepaid",
      });
      assert.equal(quote.serviceable, false);
      assert.equal(quote.serviceabilityStatus, "unavailable");
      assert.equal(quote.retryAfterSeconds, 60);
      assert.match(quote.ineligibilityReason || "", /try again after 1 minute/i);
    });

    await test("getShippingQuote STILL checks Shiprocket on free-shipping orders and blocks unserviceable pincodes", async () => {
      shippingQuote.clearShippingQuoteCacheForTesting();
      enableMockShiprocket();
      let fetchCalls = 0;
      globalThis.fetch = async () => {
        fetchCalls++;
        return jsonResponse({
          status: 200,
          data: { available_courier_companies: [] },
        });
      };

      const prepaid = await shippingQuote.getShippingQuote({
        deliveryPincode: "999999",
        subtotal: 1000, // >= freeShippingThreshold (499)
        paymentMethod: "prepaid",
      });
      assert.equal(fetchCalls, 1, "Expected Shiprocket to be called even on free-shipping prepaid orders");
      assert.equal(prepaid.serviceable, false);
      assert.equal(prepaid.serviceabilityStatus, "unserviceable");

      const cod = await shippingQuote.getShippingQuote({
        deliveryPincode: "999998",
        subtotal: 1000,
        paymentMethod: "cod",
      });
      assert.equal(cod.serviceable, false);
      assert.equal(cod.serviceabilityStatus, "unserviceable");
    });

    await test("getShippingQuote waives courier fee on verified deliverable free-shipping orders and keeps real ETA", async () => {
      shippingQuote.clearShippingQuoteCacheForTesting();
      enableMockShiprocket();
      globalThis.fetch = async () =>
        jsonResponse({
          status: 200,
          data: {
            recommended_courier_company_id: 77,
            available_courier_companies: [
              { courier_company_id: 77, courier_name: "Delhivery Air", rate: 80, etd: "Dec 26, 2026", estimated_delivery_days: "4", cod: 1, rating: 4.5 },
            ],
          },
        });

      const prepaid = await shippingQuote.getShippingQuote({
        deliveryPincode: "560038",
        subtotal: 999,
        paymentMethod: "prepaid",
      });
      assert.equal(prepaid.serviceable, true);
      assert.equal(prepaid.serviceabilityStatus, "serviceable");
      assert.equal(prepaid.finalCustomerShippingFee, 0);
      assert.equal(prepaid.courierName, "Delhivery Air");
      assert.equal(prepaid.estimatedDeliveryDays, 4);

      const cod = await shippingQuote.getShippingQuote({
        deliveryPincode: "560038",
        subtotal: 999,
        paymentMethod: "cod",
      });
      assert.equal(cod.serviceable, true);
      assert.equal(cod.finalCustomerShippingFee, 50); // codMinimumFee
    });

    await test("getShippingQuote returns unavailable on server outage and does NOT cache the failure", async () => {
      shippingQuote.clearShippingQuoteCacheForTesting();
      enableMockShiprocket();
      globalThis.fetch = async () => {
        throw new Error("ECONNRESET");
      };

      const downQuote = await shippingQuote.getShippingQuote({
        deliveryPincode: "560076",
        subtotal: 300,
        paymentMethod: "prepaid",
      });
      assert.equal(downQuote.serviceable, false);
      assert.equal(downQuote.serviceabilityStatus, "unavailable");
      assert.equal(downQuote.retryAfterSeconds, 60);

      // Server recovers on next request
      globalThis.fetch = async () =>
        jsonResponse({
          status: 200,
          data: {
            available_courier_companies: [
              { courier_company_id: 5, courier_name: "Ekart", rate: 45, etd: "Dec 25, 2026", estimated_delivery_days: "3", cod: 1 },
            ],
          },
        });
      const recovered = await shippingQuote.getShippingQuote({
        deliveryPincode: "560076",
        subtotal: 300,
        paymentMethod: "prepaid",
      });
      assert.equal(recovered.serviceable, true);
      assert.equal(recovered.finalCustomerShippingFee, 55); // 45 + 10 markup
      assert.equal(recovered.estimatedDeliveryDays, 3);
    });

    // 6. GET /api/shipping/serviceability route handler
    await test("GET /api/shipping/serviceability rejects invalid format with HTTP 400", async () => {
      const req = new NextRequest("http://localhost:3000/api/shipping/serviceability?pincode=000000");
      const res = await serviceabilityRoute.GET(req);
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.ok, false);
    });

    await test("GET /api/shipping/serviceability returns 503 with Retry-After: 60 when Shiprocket disabled", async () => {
      process.env.SHIPROCKET_ENABLED = "false";
      delete process.env.SHIPROCKET_EMAIL;
      delete process.env.SHIPROCKET_PASSWORD;

      const req = new NextRequest("http://localhost:3000/api/shipping/serviceability?pincode=560011");
      const res = await serviceabilityRoute.GET(req);
      assert.equal(res.status, 503);
      assert.equal(res.headers.get("Retry-After"), "60");
      const data = await res.json();
      assert.equal(data.ok, false);
      assert.equal(data.code, "SHIPROCKET_UNAVAILABLE");
      assert.match(data.error, /try again after 1 minute/i);
    });

    await test("GET /api/shipping/serviceability does NOT cache 503 outage and succeeds after recovery without leaking rate", async () => {
      enableMockShiprocket();
      globalThis.fetch = async () => jsonResponse({ message: "Shiprocket down" }, 502);

      const req1 = new NextRequest("http://localhost:3000/api/shipping/serviceability?pincode=560099");
      const res1 = await serviceabilityRoute.GET(req1);
      assert.equal(res1.status, 503);
      assert.equal(res1.headers.get("Retry-After"), "60");

      // Next call succeeds once Shiprocket recovers
      globalThis.fetch = async () =>
        jsonResponse({
          status: 200,
          data: {
            recommended_courier_company_id: 33,
            available_courier_companies: [
              { courier_company_id: 33, courier_name: "BlueDart", rate: 62, etd: "Dec 27, 2026", estimated_delivery_days: "5", cod: 1 },
            ],
          },
        });

      const req2 = new NextRequest("http://localhost:3000/api/shipping/serviceability?pincode=560099");
      const res2 = await serviceabilityRoute.GET(req2);
      assert.equal(res2.status, 200);
      const data2 = await res2.json();
      assert.equal(data2.ok, true);
      assert.equal(data2.serviceable, true);
      assert.equal(data2.estimatedDeliveryDays, 5);
      assert.equal(data2.estimatedDeliveryDate, "Dec 27, 2026");
      assert.equal(data2.courierName, "BlueDart");
      assert.equal(data2.codAvailable, true);
      assert.equal("rate" in data2, false, "Must never leak internal courier rate");
    });

    await test("GET /api/shipping/serviceability returns serviceable: false for invalid/unserviceable pincodes", async () => {
      enableMockShiprocket();
      globalThis.fetch = async () =>
        jsonResponse({ message: "The delivery postcode is invalid." }, 422);

      const req = new NextRequest("http://localhost:3000/api/shipping/serviceability?pincode=999999");
      const res = await serviceabilityRoute.GET(req);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.ok, true);
      assert.equal(data.serviceable, false);
      assert.match(data.message, /not available/i);
    });
  } finally {
    globalThis.fetch = origFetch;
    restoreEnv();
    shiprocket.resetShiprocketAuthCacheForTesting();
    shippingQuote.clearShippingQuoteCacheForTesting();
  }

  console.log(`\nPincode serviceability unit results: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
