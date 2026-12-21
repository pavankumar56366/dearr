# Dearr — Customer Reviews & Ratings Implementation Report

- **Branch:** `feature/customer-reviews-ratings` (created from `744541a`, preserving pre-existing uncommitted `.gitignore` and `.agents/skills.json`)
- **Status:** Complete & ready for review (NOT pushed, merged, or deployed; production DB untouched)
- **Date:** 2026-12-19

---

## 1. Repository Analysis Summary

- **Stack verified:** Next.js `16.4.6` (App Router, `output: "standalone"`), React `19.2.8`, Tailwind CSS `v4`, TypeScript `5`, Zod `4.6.6`, `mysql2/promise`, `bcryptjs` + `jose` JWT session cookie (`dearr_session`), `playwright-core`.
- **Existing review system found & preserved:**
  - `reviews` table (Migrations `001` & `016`) powering Homepage `"Our Clients Say"` (`src/components/customer/home/OurClientsSaySection.tsx`) and Admin `/admin/reviews`.
  - `marketing_reviews` table (Migration `017`) kept strictly separate from genuine customer reviews.
  - `audit_logs` (Migration `001`) and `rate_limits` (`checkRateLimit` in `src/lib/server/settings.ts`).
- **Existing routing constraint handled:** Because `src/app/api/products/[slug]/route.ts` already exists, new product review routes live under `src/app/api/products/[slug]/reviews/**` and accept **either product UUID (`id`) or URL `slug`**.
- **Existing order lifecycle:** `orders.status` (`pending | confirmed | processing | shipped | delivered | cancelled`), `orders.payment_status` (`pending | paid | failed | refunded`), `orders.payment_method` (`prepaid | cod`), `orders.rto_at`.
- **Existing image storage:** Hostinger persistent directory pattern; no `sharp` / `jimp` / `canvas` installed. Review images are therefore stored **outside `public/`** in a private persistent directory and validated + EXIF/GPS/XMP/COM metadata-stripped in pure Node.js (zero new dependencies added).

---

## 2. Created Files

### Database Migrations
- `database/migrations/018_customer_reviews_and_ratings.sql`
- `database/migrations/018_rollback_customer_reviews_and_ratings.sql`

### Shared Libraries & Server Layer
- `src/lib/reviews.ts`
- `src/lib/review-image-client.ts`
- `src/lib/server/review-image-sanitizer.ts`
- `src/lib/server/review-request-parser.ts`
- `src/lib/server/customer-reviews.ts`

### API Routes
- `src/app/api/products/[slug]/reviews/route.ts` (`GET`, `POST`)
- `src/app/api/products/[slug]/reviews/summary/route.ts` (`GET`)
- `src/app/api/products/[slug]/reviews/eligibility/route.ts` (`GET`)
- `src/app/api/reviews/[id]/route.ts` (`PATCH`, `DELETE`)
- `src/app/api/reviews/[id]/helpful/route.ts` (`POST`, `DELETE`)
- `src/app/api/reviews/[id]/report/route.ts` (`POST`)
- `src/app/api/reviews/images/[id]/route.ts` (`GET` — privacy-gated binary streamer)
- `src/app/api/account/reviews/route.ts` (`GET`)
- `src/app/api/admin/reviews/[id]/reply/route.ts` (`POST`, `PATCH`, `DELETE`)

### Customer Storefront & Account UI
- `src/components/customer/reviews/StarRating.tsx`
- `src/components/customer/reviews/ReviewLightbox.tsx`
- `src/components/customer/reviews/ReviewFormModal.tsx`
- `src/components/customer/reviews/ReviewReportModal.tsx`
- `src/components/customer/reviews/CustomerPhotoGallery.tsx`
- `src/components/customer/reviews/ReviewCard.tsx`
- `src/components/customer/reviews/ProductReviewsSection.tsx`
- `src/components/customer/reviews/index.ts`
- `src/app/account/reviews/page.tsx`
- `src/app/account/reviews/MyReviewsPageClient.tsx`

### Admin Dashboard UI
- `src/components/admin/reviews/CustomerReviewsModerationPanel.tsx`
- `src/components/admin/reviews/AdminReviewModerationExtras.tsx`

### Tests & Documentation
- `scripts/test-customer-reviews-unit.ts`
- `scripts/test-customer-reviews.ts`
- `docs/CUSTOMER_REVIEWS.md`
- `reports/customer-reviews-implementation.md`

---

## 3. Modified Files

- `.gitignore` *(includes pre-existing `/.agents/vendor/` plus new `/private_uploads/`)*
- `src/lib/admin-reviews.ts`
- `src/lib/order-model.ts`
- `src/lib/server/schema-compat.ts`
- `src/lib/server/review.ts`
- `src/lib/server/product.ts`
- `src/lib/server/order.ts`
- `src/lib/server/wishlist.ts`
- `src/app/product/[slug]/page.tsx` *(SSR summary/reviews/gallery + Product JSON-LD)*
- `src/components/customer/product/ProductDetailsClient.tsx` *(title rating jump link + `ProductReviewsSection`)*
- `src/components/customer/home/ProductCard.tsx`
- `src/components/customer/home/HomeStructuredData.tsx`
- `src/components/customer/shop/ShopPageClient.tsx`
- `src/components/customer/wishlist/WishlistItemCard.tsx`
- `src/components/customer/wishlist/WishlistPageClient.tsx`
- `src/components/customer/search/ProductMatches.tsx`
- `src/app/account/orders/[orderNumber]/OrderDetailPageClient.tsx`
- `src/components/customer/account/OrderDetail.tsx`
- `src/components/customer/account/AccountNavigation.tsx`
- `src/app/api/admin/reviews/route.ts`
- `src/app/api/admin/reviews/[id]/route.ts`
- `src/components/admin/AdminShell.tsx`
- `src/components/admin/reviews/AdminReviewsList.tsx`
- `src/components/admin/reviews/AdminReviewDetails.tsx`

---

## 4. Database Migration & Rollback

- **Forward:** `database/migrations/018_customer_reviews_and_ratings.sql` (idempotent, additive, UTF-8 `utf8mb4_unicode_ci`, InnoDB, generated stored unique key `uq_reviews_active_user_product`, 5 companion tables).
- **Rollback:** `database/migrations/018_rollback_customer_reviews_and_ratings.sql`.
- **Production DB status:** Untouched.

---

## 5. Verification & Actual Test Results

| Check | Command | Result |
|---|---|---|
| Dependency install | `npm ci --prefer-offline --no-audit --no-fund` | **PASS** (401 packages) |
| Standalone Unit Tests | `./node_modules/.bin/tsx scripts/test-customer-reviews-unit.ts` | **PASS — 48 passed, 0 failed** |
| TypeScript check | `./node_modules/.bin/tsc --noEmit` | **PASS — 0 errors** |
| ESLint (all new review files) | `./node_modules/.bin/eslint ...` | **PASS — 0 errors, 0 warnings** |
| ESLint (modified legacy files) | `./node_modules/.bin/eslint ...` | Pre-existing legacy `no-explicit-any` / `set-state-in-effect` warnings & errors remain in untouched lines (197 errors, 21 warnings across existing files; removed the single `review as any` we had added in `AdminReviewDetails.tsx`) |
| Production Build | `npm run build` | **PASS** (`next build --webpack && node scripts/postbuild.js`, 148/148 pages, `.next/standalone/server.js` verified) |
| Git whitespace check | `git diff --check` | **PASS — 0 issues** |
| Live MySQL Integration Suite | `scripts/test-customer-reviews.ts` | **NOT RUN** — no MySQL server, `mysql` CLI, or `.env.test.local` configured in this environment |
| Live Browser Screenshots (`320px–1440px`) | Playwright against running app | **NOT RUN** — no database/env configured locally for rendering live product/review data |

---

## 6. Security Implementation Summary

- Server-only identity, ownership, delivered-purchase, prepaid+COD, non-RTO, non-refunded verification.
- Duplicate prevention enforced both in transaction (`FOR UPDATE`) and DB (`UNIQUE KEY uq_reviews_active_user_product`).
- Pending-edit staging keeps previously published reviews live until admin approves/rejects the revision.
- CSRF/Origin enforcement (`assertSafeOrigin`) and persistent DB rate limiting (`checkRateLimit`).
- Parameterized SQL + strict allowlist `ORDER BY` + Zod `.strict()` schemas.
- Private upload storage outside `public/` + privacy-gated `/api/reviews/images/[id]` with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`.
- Pure-Node magic-byte verification, MIME match, SVG/markup/extension blocking, dimension/20 MP pixel cap, and EXIF/GPS/XMP/IPTC/comment stripping.
- Privacy-friendly display names (`Aarav S.`); no email, phone, address, order ID, or user ID leaked publicly.
- Admin actions logged to `review_moderation_logs` and `audit_logs`; admins cannot edit customer review text or star ratings.

---

## 7. Required Environment Variables

- **None strictly required.**
- **Optional:** `REVIEWS_UPLOAD_DIR` — overrides default private review upload path (`/home/u209580425/domains/dearr.in/private_uploads/reviews` on Hostinger, `./private_uploads/reviews` locally).

---

## 8. Known Limitations & Follow-Up Items

1. **No server-side `sharp` resizing/transcoding:** Because `sharp` is not installed (no unapproved dependency changes), resizing/WebP conversion/thumbnail generation runs client-side via `<canvas>`, while the server enforces binary validation, dimension/pixel limits, and metadata stripping. Server-side `sharp` processing can be added later if approved.
2. **Pre-existing ESLint issues in legacy files:** Existing files (`product.ts`, `wishlist.ts`, `AdminReviewsList.tsx`, etc.) carry pre-existing `no-explicit-any` and `react-hooks/set-state-in-effect` findings (and `AdminReviewsList.tsx` now has unused icon imports left over from replacing the legacy inline table).
3. **Unverified runtime checks in this environment:** Execute `scripts/test-customer-reviews.ts` against a local `dearr_test` MySQL instance after applying Migration `018`, and capture/inspect desktop & mobile (`320px–1440px`) Playwright screenshots before merging to `main`.
4. **Admin detail page re-fetch after initial `AdminReviewDetails` edit:** Because we preserved the `AdminReviewDetails` component structure, verify `/admin/reviews/[id]` displays newly added `AdminReviewModerationExtras` sections smoothly with Migration `018` data.

---

## 9. Manual Acceptance Checklist & Deployment

See [`docs/CUSTOMER_REVIEWS.md`](../docs/CUSTOMER_REVIEWS.md) §6 (Hostinger Deployment Instructions) and §9 (Manual Acceptance Testing Checklist).
