# Dearr — Customer Reviews & Ratings Documentation

Complete technical and operational reference for Dearr's Customer Reviews & Ratings system (implemented on branch `feature/customer-reviews-ratings`).

---

## 1. Architecture Summary

Rather than creating a duplicate competing `product_reviews` table, this implementation **additively extends** the existing `reviews` table created in Migrations `001` and `016`. This keeps:

- Existing **Homepage Testimonials** (`"Our Clients Say"`, `show_on_homepage`, `homepage_sort_order`) intact.
- **Marketing Highlights** strictly isolated inside `marketing_reviews` (Migration `017`).
- Legacy `status = 'approved'` records treated as publicly published alongside `status = 'published'`.

### Key Modules

| Layer | File | Purpose |
|---|---|---|
| Shared types, Zod schemas & helpers | `src/lib/reviews.ts` | Validation, rating distribution math, privacy display names, sort allowlist, eligibility evaluator |
| Client image optimizer | `src/lib/review-image-client.ts` | Resizes images to max `1600px` WebP/JPEG and `400px` thumbnail via HTML5 `<canvas>` before upload |
| Server image sanitizer & private storage | `src/lib/server/review-image-sanitizer.ts` | Magic-byte checks, strict MIME match, SVG/markup rejection, dimension/pixel limits, pure-Node EXIF/GPS/XMP/COM stripping, private Hostinger storage |
| Server repository | `src/lib/server/customer-reviews.ts` | Parameterized SQL, transactions, eligibility, CRUD, pending-edit staging, helpful voting, reporting, admin moderation, replies, audit logging, batched card ratings |
| Multipart/JSON request parser | `src/lib/server/review-request-parser.ts` | Parses `multipart/form-data` (up to 5 images + thumbnails) or JSON safely |
| Schema compatibility | `src/lib/server/schema-compat.ts` | Detects Migration `018` columns/tables safely without running unapproved DDL |
| Storefront UI | `src/components/customer/reviews/*` | `StarRating`, `ProductRatingBadge`, `ReviewLightbox`, `ReviewFormModal`, `ReviewReportModal`, `CustomerPhotoGallery`, `ReviewCard`, `ProductReviewsSection` |
| Account UI | `src/app/account/reviews/*`, `src/components/customer/account/OrderDetail.tsx` | `My Reviews` page and delivered-order `Write a Review` / `Edit Review` / `View Review` actions |
| Admin UI | `src/components/admin/reviews/CustomerReviewsModerationPanel.tsx`, `AdminReviewModerationExtras.tsx` | Stats cards, server-filtered table, reject-with-reason, hide/restore, delete confirmation, pending-edit approval, private photo viewer, reports, official Dearr replies, audit timeline |

---

## 2. Database Migration & Rollback

### Apply Migration `018`

Back up the database first, verify there are no duplicate active `(user_id, product_id)` rows in `reviews`:

```sql
SELECT user_id, product_id, COUNT(*) AS cnt
FROM reviews
WHERE user_id IS NOT NULL
GROUP BY user_id, product_id
HAVING cnt > 1;
```

Then run:

```bash
mysql -h <DB_HOST> -P <DB_PORT> -u <DB_USER> -p <DB_NAME> < database/migrations/018_customer_reviews_and_ratings.sql
```

### What Migration `018` Adds

- Extends `reviews.status` ENUM additively to `('pending', 'approved', 'published', 'rejected', 'flagged', 'hidden')`.
- Adds lifecycle columns on `reviews`: `order_item_id`, `variant_label`, `moderation_reason`, `moderated_by`, `moderated_at`, `edited_at`, `deleted_at`, `helpful_count`, `report_count`, `has_pending_edit`, `pending_edit_json`, and stored generated column `active_user_product_key` with `UNIQUE KEY uq_reviews_active_user_product`.
  - Allows **at most one non-deleted review per `(user_id, product_id)`**, enforced atomically at database level even under concurrent submissions.
  - Soft-deleting sets `deleted_at`, making `active_user_product_key` `NULL` so the customer can submit a fresh review if still eligible.
- Adds composite indexes for fast product listing, sorting, filtering, and batched rating aggregation.
- Creates companion tables: `review_images`, `review_helpful_votes`, `review_reports`, `review_replies`, `review_moderation_logs`.

### Rollback Procedure

1. Take a full database backup.
2. Temporarily stop traffic using the new reviews endpoints.
3. Execute:
   ```bash
   mysql -h <DB_HOST> -P <DB_PORT> -u <DB_USER> -p <DB_NAME> < database/migrations/018_rollback_customer_reviews_and_ratings.sql
   ```
   This converts `published` → `approved` and `hidden` → `rejected`, drops the 5 companion tables, and removes only the additive columns/indexes from `reviews`.

---

## 3. Customer Review Eligibility & Moderation Workflow

### Server-Verified Purchase Eligibility

A customer can submit a review for a product only when:

1. Authenticated via valid `dearr_session` JWT (`requireUser()`).
2. Owns an order (`orders.user_id = session.user.id`) containing `order_items.product_id = product.id`.
3. `orders.status = 'delivered'` (supports **both prepaid and COD** delivered orders).
4. `orders.rto_at IS NULL` (returned-to-origin orders are excluded).
5. `orders.payment_status NOT IN ('refunded', 'failed')`.
6. No existing non-deleted review for that `(user_id, product_id)`.

Variants (color/size) roll up to the parent product's rating, while the purchased `variant_label` snapshot is displayed on the review card.

### Moderation Statuses & Pending-Edit Policy

- **New reviews** start as `pending` (not publicly visible, not counted in ratings or gallery).
- **Published reviews** (`status IN ('published', 'approved') AND deleted_at IS NULL`) contribute to:
  - Product average rating & distribution
  - Product cards (home, shop, category, search, related, wishlist)
  - Customer photo gallery
  - Public review listing
  - Product & Homepage JSON-LD structured data
- **Editing a published review:** The **previously published version remains visible** while the edit is staged in `pending_edit_json` (`has_pending_edit = 1`) and newly uploaded revision photos are saved with `is_pending_revision = 1, moderation_status = 'pending'`.
  - When an admin clicks **Approve Edit**, the staged rating/title/body/image additions/removals are atomically promoted to the live review.
  - When an admin clicks **Reject Edit**, the staged revision and its images are discarded, `moderation_reason` is shown to the author, and the previously published version remains live.
- **Editing a pending, rejected, or hidden review:** Updates the main fields directly, clears `moderation_reason`, and resets `status = 'pending'` for approval.
- **Admins cannot** silently edit customer review text or star ratings. Honest negative reviews should not be rejected.

### Batch Rating Aggregates (No Drift, No N+1)

Ratings are computed via a single indexed `GROUP BY product_id` query (`getProductRatingSummariesBatch`) across home, shop, category, search, related, trending, and wishlist queries — eliminating N+1 queries and guaranteeing aggregates stay exact immediately after approve, reject, hide, restore, edit, or delete.

---

## 4. API Reference

> **Note on dynamic segment:** Because Dearr already routes `/api/products/[slug]`, product review endpoints use `[slug]` and accept **either a product UUID (`id`) or URL `slug`**.

| Method | Route | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/products/[slug]/reviews` | Public (session-aware) | Paginated published reviews (`page`, `pageSize` ≤ 25, `sort=recent\|helpful\|highest\|lowest`, `rating=1..5`, `withPhotos=1`, `includeSummary=1`, `includeGallery=1`). Uses `private, no-store` when personalized. |
| `POST` | `/api/products/[slug]/reviews` | Customer + CSRF | Submit new review (`multipart/form-data` or JSON). Starts as `pending`. |
| `GET` | `/api/products/[slug]/reviews/summary` | Public | Aggregate rating, 5→1 star distribution, photo count, optional `?includePhotos=1`. |
| `GET` | `/api/products/[slug]/reviews/eligibility` | Public (never cached) | Server-verified eligibility + existing review (if logged in) + moderation feedback. |
| `PATCH` | `/api/reviews/[id]` | Owner + CSRF | Edit own review (stages pending edit if already published). |
| `DELETE` | `/api/reviews/[id]` | Owner / Admin + CSRF | Soft-delete review & delete physical private image files. |
| `POST` | `/api/reviews/[id]/helpful` | Customer + CSRF | Add helpful vote (blocks self-voting & duplicates). |
| `DELETE` | `/api/reviews/[id]/helpful` | Customer + CSRF | Remove helpful vote. |
| `POST` | `/api/reviews/[id]/report` | Customer + CSRF | Report review (`spam`, `offensive`, `fake`, `irrelevant`, `personal_info`, `other`). Deduplicated per user. |
| `GET` | `/api/reviews/images/[id]` | Conditional | Streams private image (`?variant=thumb`). Public only when review & image are published; otherwise owner or admin only (`401`/`403`). |
| `GET` | `/api/account/reviews` | Customer | List current customer's reviews (all statuses + replies + feedback). |
| `GET` | `/api/admin/reviews` | Admin | Server-filtered & paginated list + 7 dashboard stats (`search`, `product`, `customer`, `status`, `rating`, `dateFrom`, `dateTo`, `reportedOnly`, `withPhotosOnly`, `pendingEditsOnly`, `homepageOnly`, `page`, `pageSize`). |
| `GET` | `/api/admin/reviews/[id]` | Admin | Full review detail incl. private images, reports, official reply, pending edit, and audit logs. |
| `PATCH` | `/api/admin/reviews/[id]` | Admin + CSRF | Actions: `approve`, `reject`, `hide`, `restore`, `approve_edit`, `reject_edit`, `resolve_reports`, `dismiss_reports`, plus legacy homepage curation fields. |
| `DELETE` | `/api/admin/reviews/[id]` | Admin + CSRF | Soft-delete review, remove files, write audit logs, revalidate caches. |
| `POST`/`PATCH`/`DELETE` | `/api/admin/reviews/[id]/reply` | Admin + CSRF | Create, update, or delete official Dearr reply. |

---

## 5. Image Storage & Privacy

- Review images are stored **outside `public/`** in a persistent Hostinger directory:
  1. `REVIEWS_UPLOAD_DIR` env var if set (recommended for custom paths/tests).
  2. `/home/u209580425/domains/dearr.in/private_uploads/reviews` if `/home/u209580425/domains/dearr.in` exists.
  3. `<cwd>/private_uploads/reviews` locally (gitignored).
- Never exposed directly by static file server — always gated by `GET /api/reviews/images/[id]`.
- Pure-Node server checks enforce: max 5 images/review, max 5 MB each, magic bytes (`JPEG`, `PNG`, `WebP`), strict MIME-to-signature match, SVG/HTML/XML/double-extension rejection, dimension parsing (`≤ 6000×6000px`, `≤ 20 MP`), UUID-only storage keys (anti-path-traversal), and EXIF/GPS/XMP/IPTC/comment metadata stripping.
- Client compresses & resizes to `1600px` WebP/JPEG + `400px` thumbnail via `<canvas>` before upload.

### Known Server-Side Media Note

Because `sharp` is not installed in this repository, server-side binary re-encoding/resizing is not run in Node.js — resizing/WebP conversion happens client-side, while the server enforces binary validation, dimensions/pixel caps, and metadata stripping. If server-side re-encoding is later desired, `sharp` can be evaluated after explicit dependency approval.

---

## 6. Hostinger Deployment Instructions

1. **Back up** the production MySQL database.
2. **Create persistent private upload directory** outside the ephemeral deployment folder:
   ```bash
   mkdir -p /home/u209580425/domains/dearr.in/private_uploads/reviews
   chmod 750 /home/u209580425/domains/dearr.in/private_uploads/reviews
   ```
3. **Optional Environment Variable:**
   - `REVIEWS_UPLOAD_DIR` (defaults automatically to `/home/u209580425/domains/dearr.in/private_uploads/reviews` when on Hostinger). No other new env vars are required.
4. **Run Migration `018`** manually against the production database (after duplicate check above).
5. **Deploy** the Next.js standalone build as usual (`npm run build`).
6. **Verify** a test order review flow on staging/production (submit → admin approve → confirm public visibility & JSON-LD → confirm unapproved image returns `401`/`403` to guests).

---

## 7. Security Controls Summary

- Cookie-based JWT auth (`requireUser` / `requireAdmin`) with `tokenVersion` revocation check.
- Origin/Host CSRF validation (`assertSafeOrigin`) on all state-changing endpoints.
- Database-backed persistent rate limiting (`checkRateLimit`) on review create (8/hr), edit (20/hr), helpful votes (60/10m), and reports (15/hr).
- Strict Zod `.strict()` schemas and allowlisted `ORDER BY` sorting.
- Parameterized `mysql2/promise` SQL queries only.
- Privacy-safe author display (`Aarav S.`). Email, phone, address, full order ID, and internal `user_id` are never returned in public APIs.
- React text escaping + `JSON.stringify(...).replace(/</g, "\\u003c")` in JSON-LD.
- `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'` on served review image bytes.
- Every admin moderation, delete, and reply action is logged to both `review_moderation_logs` and `audit_logs`.

---

## 8. Admin Usage Guide

1. Open **Admin Dashboard → Reviews & Ratings** (`/admin/reviews`).
2. Review KPI cards (Total, Published, Pending, Rejected, Reported, Avg Rating, With Photos).
3. Filter by status, rating, product, customer, date range, reported, with photos, or pending edits.
4. Click the **Eye** icon to open `/admin/reviews/[id]` for full images, customer reports, pending edit comparison, official Dearr reply editor, and moderation audit history.
5. Use **Approve**, **Reject** (reason required, shown to customer), **Hide**, **Restore**, **Approve Edit / Reject Edit**, or **Delete** (confirmation required).
6. Use **+ Home / On Home** to feature approved customer reviews in the homepage `"Our Clients Say"` curator.

---

## 9. Manual Acceptance Testing Checklist

- [ ] Guest sees **Sign in to Review** and returns to `#customer-reviews` after login.
- [ ] Logged-in customer without delivered order sees delivery-required message.
- [ ] Customer with **prepaid delivered** and **COD delivered** order can submit review with photos.
- [ ] Cancelled, undelivered, RTO, and refunded orders are blocked server-side (`403`).
- [ ] Duplicate and concurrent double submissions return `409`.
- [ ] Pending review and its photos are hidden from public product page, gallery, ratings, and JSON-LD; direct `/api/reviews/images/[id]` returns `401`/`403` to other users.
- [ ] Admin approval publishes review, updates product card ratings, PDP summary, gallery, and JSON-LD.
- [ ] Admin rejection requires reason; customer sees feedback and can edit & resubmit.
- [ ] Editing a published review keeps the old version visible until admin approves or rejects the edit.
- [ ] Helpful voting works optimistically, rolls back on error, blocks self-voting, and persists.
- [ ] Reporting deduplicates per user and increments open report count in Admin.
- [ ] Official Dearr reply appears cleanly on PDP and in `My Reviews`.
- [ ] Responsive layout verified at `320px`, `360px`, `390px`, `412px`, `768px`, `1024px`, and `1440px` with no horizontal overflow or sticky bar collisions.
