/**
 * Integration tests for Dearr Customer Reviews & Ratings System.
 * STRICTLY targets local loopback MySQL database `dearr_test`.
 *
 * Usage (with .env.test.local configured and Migration 018 applied to dearr_test):
 *   DEARR_TEST_MODE=true npx tsx scripts/test-customer-reviews.ts
 */

import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";

// Mock server-only and next/headers / next/cache for standalone Node execution
require.cache[require.resolve("server-only")] = {
  id: require.resolve("server-only"),
  filename: require.resolve("server-only"),
  loaded: true,
  exports: {},
} as any;

let currentMockSessionToken: string | null = null;

require.cache[require.resolve("next/headers")] = {
  id: require.resolve("next/headers"),
  filename: require.resolve("next/headers"),
  loaded: true,
  exports: {
    cookies: async () => ({
      get: (name: string) =>
        name === "dearr_session" && currentMockSessionToken
          ? { name, value: currentMockSessionToken }
          : undefined,
      set: () => {},
      delete: () => {},
    }),
  },
} as any;

require.cache[require.resolve("next/cache")] = {
  id: require.resolve("next/cache"),
  filename: require.resolve("next/cache"),
  loaded: true,
  exports: {
    revalidatePath: () => {},
  },
} as any;

import { loadTestEnvironment, assertTestDatabaseSafety } from "./test-db-safety";

loadTestEnvironment();
assertTestDatabaseSafety();

function makeTinyPng(): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    return Buffer.concat([len, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(32, 0);
  ihdr.writeUInt32BE(32, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01])),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function runTests() {
  const safeConfig = assertTestDatabaseSafety({
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT || "3306", 10),
    database: "dearr_test",
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    isTestMode: true,
  });

  const tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "dearr-rev-int-"));
  process.env.REVIEWS_UPLOAD_DIR = tempUploadDir;

  const pool = mysql.createPool({
    ...safeConfig,
    connectionLimit: 6,
    waitForConnections: true,
  });

  const { createSessionToken } = await import("../src/lib/server/auth");
  const productReviewsRoute = await import("../src/app/api/products/[slug]/reviews/route");
  const summaryRoute = await import("../src/app/api/products/[slug]/reviews/summary/route");
  const eligibilityRoute = await import("../src/app/api/products/[slug]/reviews/eligibility/route");
  const reviewRoute = await import("../src/app/api/reviews/[id]/route");
  const helpfulRoute = await import("../src/app/api/reviews/[id]/helpful/route");
  const reportRoute = await import("../src/app/api/reviews/[id]/report/route");
  const imageRoute = await import("../src/app/api/reviews/images/[id]/route");
  const adminReviewsRoute = await import("../src/app/api/admin/reviews/route");
  const adminReviewDetailRoute = await import("../src/app/api/admin/reviews/[id]/route");
  const adminReplyRoute = await import("../src/app/api/admin/reviews/[id]/reply/route");

  let passed = 0;
  let failed = 0;
  const assert = (title: string, cond: boolean, detail?: string) => {
    if (cond) {
      passed++;
      console.log(`  ✓ PASS: ${title}${detail ? ` (${detail})` : ""}`);
    } else {
      failed++;
      console.error(`  ✗ FAIL: ${title}${detail ? ` (${detail})` : ""}`);
    }
  };

  const runId = crypto.randomUUID().slice(0, 8);
  const hash = await bcrypt.hash("TestPass123!", 10);

  const buyerId = crypto.randomUUID();
  const codBuyerId = crypto.randomUUID();
  const otherUserId = crypto.randomUUID();
  const adminId = crypto.randomUUID();
  const productId = crypto.randomUUID();
  const productSlug = `test-review-item-${runId}`;
  const otherProductId = crypto.randomUUID();
  const otherProductSlug = `test-other-item-${runId}`;

  const buyerToken = await createSessionToken({ id: buyerId, email: `buyer.${runId}@dearr.test`, fullName: "Aarav Test", role: "customer" });
  const codBuyerToken = await createSessionToken({ id: codBuyerId, email: `cod.${runId}@dearr.test`, fullName: "Priya Test", role: "customer" });
  const otherToken = await createSessionToken({ id: otherUserId, email: `other.${runId}@dearr.test`, fullName: "Rohan Test", role: "customer" });
  const adminToken = await createSessionToken({ id: adminId, email: `admin.${runId}@dearr.test`, fullName: "Admin Test", role: "admin" });

  const originHeaders = {
    origin: "http://localhost:3000",
    host: "localhost:3000",
  };

  try {
    // Seed profiles
    await pool.query(
      `INSERT INTO profiles (id, email, password_hash, full_name, role, status) VALUES
       (?, ?, ?, 'Aarav Test', 'customer', 'active'),
       (?, ?, ?, 'Priya Test', 'customer', 'active'),
       (?, ?, ?, 'Rohan Test', 'customer', 'active'),
       (?, ?, ?, 'Admin Test', 'admin', 'active')`,
      [buyerId, `buyer.${runId}@dearr.test`, hash, codBuyerId, `cod.${runId}@dearr.test`, hash, otherUserId, `other.${runId}@dearr.test`, hash, adminId, `admin.${runId}@dearr.test`, hash]
    );

    // Seed products
    await pool.query(
      `INSERT INTO products (id, name, slug, description, price, stock_quantity, is_active) VALUES
       (?, 'Test Figurine', ?, 'Precision 3D printed figurine for review testing', 499, 10, 1),
       (?, 'Other Product', ?, 'Another test product', 299, 10, 1)`,
      [productId, productSlug, otherProductId, otherProductSlug]
    );

    // Seed orders: prepaid delivered, COD delivered, shipped undelivered, cancelled
    const makeOrder = async (userId: string, prodId: string, status: string, payStatus: string, payMethod: string) => {
      const orderId = crypto.randomUUID();
      await pool.query(
        `INSERT INTO orders (
           id, order_number, user_id, status, payment_status, payment_method,
           subtotal, discount_amount, shipping_amount, total_amount, currency,
           shipping_full_name, shipping_phone, shipping_address_line_1,
           shipping_city, shipping_state, shipping_postal_code, shipping_country,
           delivered_at
         ) VALUES (?, ?, ?, ?, ?, ?, 499, 0, 0, 499, 'INR', 'Test User', '9876543210', '123 Test St', 'Hyderabad', 'Telangana', '500001', 'India', ?)`,
        [orderId, `DEAR-T${crypto.randomBytes(3).toString("hex")}`, userId, status, payStatus, payMethod, status === "delivered" ? new Date() : null]
      );
      await pool.query(
        `INSERT INTO order_items (id, order_id, product_id, product_name, unit_price, quantity, discount_amount, line_total)
         VALUES (?, ?, ?, 'Test Figurine', 499, 1, 0, 499)`,
        [crypto.randomUUID(), orderId, prodId]
      );
    };

    await makeOrder(buyerId, productId, "delivered", "paid", "prepaid");
    await makeOrder(codBuyerId, productId, "delivered", "pending", "cod");
    await makeOrder(otherUserId, productId, "shipped", "paid", "prepaid");
    await makeOrder(otherUserId, otherProductId, "cancelled", "pending", "cod");

    // 1. Guest review attempt -> 401
    currentMockSessionToken = null;
    const guestRes = await productReviewsRoute.POST(
      new NextRequest(`http://localhost:3000/api/products/${productSlug}/reviews`, {
        method: "POST",
        headers: { ...originHeaders, "content-type": "application/json" },
        body: JSON.stringify({ rating: 5, description: "Attempting guest review submission." }),
      }),
      { params: Promise.resolve({ slug: productSlug }) }
    );
    assert("Guest POST review rejected with 401", guestRes.status === 401);

    // 2. Undelivered order -> 403
    currentMockSessionToken = otherToken;
    const undelRes = await productReviewsRoute.POST(
      new NextRequest(`http://localhost:3000/api/products/${productSlug}/reviews`, {
        method: "POST",
        headers: { ...originHeaders, "content-type": "application/json" },
        body: JSON.stringify({ rating: 4, description: "Trying to review before delivery." }),
      }),
      { params: Promise.resolve({ slug: productSlug }) }
    );
    assert("Undelivered order rejected with 403", undelRes.status === 403);

    // 3. Cancelled order / wrong product -> 403
    const cancelRes = await productReviewsRoute.POST(
      new NextRequest(`http://localhost:3000/api/products/${otherProductSlug}/reviews`, {
        method: "POST",
        headers: { ...originHeaders, "content-type": "application/json" },
        body: JSON.stringify({ rating: 2, description: "Trying to review cancelled order." }),
      }),
      { params: Promise.resolve({ slug: otherProductSlug }) }
    );
    assert("Cancelled order rejected with 403", cancelRes.status === 403);

    // 4. Eligible delivered prepaid customer submits review with photo -> 201 pending
    currentMockSessionToken = buyerToken;
    const fd = new FormData();
    fd.append("rating", "5");
    fd.append("title", "Superb print");
    fd.append("description", "Smooth surface finish and gorgeous packaging!");
    fd.append("images", new File([new Uint8Array(makeTinyPng())], "sample.png", { type: "image/png" }));

    const createRes = await productReviewsRoute.POST(
      new NextRequest(`http://localhost:3000/api/products/${productSlug}/reviews`, {
        method: "POST",
        headers: originHeaders,
        body: fd,
      }),
      { params: Promise.resolve({ slug: productSlug }) }
    );
    const createdJson = await createRes.json();
    assert("Eligible prepaid buyer creates pending review (201)", createRes.status === 201 && createdJson.review?.status === "pending");
    const reviewId = createdJson.review?.id as string;
    const imageId = createdJson.review?.images?.[0]?.id as string;

    // 5. Pending review privacy (public list, summary, and image access blocked for others)
    currentMockSessionToken = otherToken;
    const pubWhilePending = await (await summaryRoute.GET(
      new NextRequest(`http://localhost:3000/api/products/${productSlug}/reviews/summary`),
      { params: Promise.resolve({ slug: productSlug }) }
    )).json();
    assert("Pending review excluded from public rating summary", pubWhilePending.summary?.reviewCount === 0);

    const privImgOther = await imageRoute.GET(
      new NextRequest(`http://localhost:3000/api/reviews/images/${imageId}`),
      { params: Promise.resolve({ id: imageId }) }
    );
    assert("Pending review image blocked for other user (403)", privImgOther.status === 403);

    // 6. Concurrent duplicate submission by COD buyer -> exactly one 201, one 409
    currentMockSessionToken = codBuyerToken;
    const makeCodPost = () =>
      productReviewsRoute.POST(
        new NextRequest(`http://localhost:3000/api/products/${productSlug}/reviews`, {
          method: "POST",
          headers: { ...originHeaders, "content-type": "application/json" },
          body: JSON.stringify({ rating: 4, title: "COD review", description: "Delivered safely via cash on delivery!" }),
        }),
        { params: Promise.resolve({ slug: productSlug }) }
      );
    const [r1, r2] = await Promise.all([makeCodPost(), makeCodPost()]);
    const statuses = [r1.status, r2.status].sort();
    assert("Concurrent duplicate COD submission yields [201, 409]", statuses[0] === 201 && statuses[1] === 409, JSON.stringify(statuses));
    const codReviewJson = await (r1.status === 201 ? r1 : r2).json();
    const codReviewId = codReviewJson.review?.id as string;

    // 7. Unauthorized edit/delete by another user -> 403
    currentMockSessionToken = otherToken;
    const unauthEdit = await reviewRoute.PATCH(
      new NextRequest(`http://localhost:3000/api/reviews/${reviewId}`, {
        method: "PATCH",
        headers: { ...originHeaders, "content-type": "application/json" },
        body: JSON.stringify({ rating: 1, description: "Malicious hijack attempt text." }),
      }),
      { params: Promise.resolve({ id: reviewId }) }
    );
    assert("Unauthorized edit blocked with 403", unauthEdit.status === 403);

    const unauthDelete = await reviewRoute.DELETE(
      new NextRequest(`http://localhost:3000/api/reviews/${reviewId}`, {
        method: "DELETE",
        headers: originHeaders,
      }),
      { params: Promise.resolve({ id: reviewId }) }
    );
    assert("Unauthorized delete blocked with 403", unauthDelete.status === 403);

    // 8. Admin authorization check
    currentMockSessionToken = otherToken;
    const custAdminList = await adminReviewsRoute.GET(
      new NextRequest("http://localhost:3000/api/admin/reviews")
    );
    assert("Non-admin blocked from /api/admin/reviews (403)", custAdminList.status === 403);

    // 9. Admin approves both reviews -> summary updates accurately (avg 4.5, count 2)
    currentMockSessionToken = adminToken;
    const app1 = await adminReviewDetailRoute.PATCH(
      new NextRequest(`http://localhost:3000/api/admin/reviews/${reviewId}`, {
        method: "PATCH",
        headers: { ...originHeaders, "content-type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: reviewId }) }
    );
    const app2 = await adminReviewDetailRoute.PATCH(
      new NextRequest(`http://localhost:3000/api/admin/reviews/${codReviewId}`, {
        method: "PATCH",
        headers: { ...originHeaders, "content-type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: codReviewId }) }
    );
    assert("Admin approves both reviews", app1.status === 200 && app2.status === 200);

    currentMockSessionToken = null;
    const pubAfter = await (await summaryRoute.GET(
      new NextRequest(`http://localhost:3000/api/products/${productSlug}/reviews/summary`),
      { params: Promise.resolve({ slug: productSlug }) }
    )).json();
    assert("Published aggregate accurate (avg 4.5, count 2)", pubAfter.summary?.reviewCount === 2 && pubAfter.summary?.averageRating === 4.5);

    const pubImgNow = await imageRoute.GET(
      new NextRequest(`http://localhost:3000/api/reviews/images/${imageId}`),
      { params: Promise.resolve({ id: imageId }) }
    );
    assert("Published review image publicly accessible (200)", pubImgNow.status === 200);

    // 10. Helpful voting: self-vote blocked, duplicate vote idempotent
    currentMockSessionToken = buyerToken;
    const selfVote = await helpfulRoute.POST(
      new NextRequest(`http://localhost:3000/api/reviews/${reviewId}/helpful`, { method: "POST", headers: originHeaders }),
      { params: Promise.resolve({ id: reviewId }) }
    );
    assert("Self helpful vote blocked (403)", selfVote.status === 403);

    currentMockSessionToken = otherToken;
    const v1 = await (await helpfulRoute.POST(
      new NextRequest(`http://localhost:3000/api/reviews/${reviewId}/helpful`, { method: "POST", headers: originHeaders }),
      { params: Promise.resolve({ id: reviewId }) }
    )).json();
    const v2 = await (await helpfulRoute.POST(
      new NextRequest(`http://localhost:3000/api/reviews/${reviewId}/helpful`, { method: "POST", headers: originHeaders }),
      { params: Promise.resolve({ id: reviewId }) }
    )).json();
    assert("Helpful vote deduplicated at DB level", v1.helpfulCount === 1 && v2.helpfulCount === 1);

    // 11. Reporting deduplicated
    const rep1 = await reportRoute.POST(
      new NextRequest(`http://localhost:3000/api/reviews/${reviewId}/report`, {
        method: "POST",
        headers: { ...originHeaders, "content-type": "application/json" },
        body: JSON.stringify({ reason: "spam", details: "Test report" }),
      }),
      { params: Promise.resolve({ id: reviewId }) }
    );
    const rep2 = await reportRoute.POST(
      new NextRequest(`http://localhost:3000/api/reviews/${reviewId}/report`, {
        method: "POST",
        headers: { ...originHeaders, "content-type": "application/json" },
        body: JSON.stringify({ reason: "spam" }),
      }),
      { params: Promise.resolve({ id: reviewId }) }
    );
    assert("Duplicate review report blocked with 409", rep1.status === 201 && rep2.status === 409);

    // 12. Official Dearr reply
    currentMockSessionToken = adminToken;
    const replyRes = await adminReplyRoute.POST(
      new NextRequest(`http://localhost:3000/api/admin/reviews/${reviewId}/reply`, {
        method: "POST",
        headers: { ...originHeaders, "content-type": "application/json" },
        body: JSON.stringify({ body: "Thank you for supporting Dearr!" }),
      }),
      { params: Promise.resolve({ id: reviewId }) }
    );
    assert("Admin posts official Dearr reply (200)", replyRes.status === 200);

    // 13. Sorting & Filtering & Eligibility check
    currentMockSessionToken = buyerToken;
    const eligCheck = await (await eligibilityRoute.GET(
      new NextRequest(`http://localhost:3000/api/products/${productSlug}/reviews/eligibility`),
      { params: Promise.resolve({ slug: productSlug }) }
    )).json();
    assert("Already-reviewed eligibility returned", eligCheck.reason === "already_reviewed");

    const filteredRes = await (await productReviewsRoute.GET(
      new NextRequest(`http://localhost:3000/api/products/${productSlug}/reviews?rating=5&withPhotos=1&sort=helpful`),
      { params: Promise.resolve({ slug: productSlug }) }
    )).json();
    assert("Filtered 5-star + withPhotos returns 1 review", filteredRes.reviews?.length === 1 && filteredRes.reviews[0].id === reviewId);

    // Cleanup test rows
    await pool.query("DELETE FROM reviews WHERE product_id IN (?, ?)", [productId, otherProductId]);
    await pool.query("DELETE FROM orders WHERE user_id IN (?, ?, ?)", [buyerId, codBuyerId, otherUserId]);
    await pool.query("DELETE FROM products WHERE id IN (?, ?)", [productId, otherProductId]);
    await pool.query("DELETE FROM profiles WHERE id IN (?, ?, ?, ?)", [buyerId, codBuyerId, otherUserId, adminId]);
  } finally {
    await pool.end();
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
  }

  console.log(`\nIntegration Test Summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Integration test error:", err);
  process.exit(1);
});
