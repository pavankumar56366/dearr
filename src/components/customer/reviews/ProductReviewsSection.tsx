"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircleIcon, CheckIcon, ClockIcon } from "@/components/customer/Icons";
import { useAuth } from "@/context/AuthContext";
import {
  REVIEW_PAGE_SIZE_DEFAULT,
  type CustomerGalleryPhoto,
  type CustomerOwnReview,
  type ProductRatingSummary,
  type PublicReviewItem,
  type ReviewEligibilityResponse,
  type ReviewSortOption,
} from "@/lib/reviews";
import { StarRating } from "./StarRating";
import { CustomerPhotoGallery } from "./CustomerPhotoGallery";
import { ReviewCard } from "./ReviewCard";
import { ReviewFormModal } from "./ReviewFormModal";
import { ReviewReportModal } from "./ReviewReportModal";

interface ProductReviewsSectionProps {
  productId: string;
  productSlug: string;
  productName: string;
  productImage?: string | null;
  initialSummary?: ProductRatingSummary | null;
  initialReviews?: PublicReviewItem[];
  initialTotal?: number;
  initialHasMore?: boolean;
  initialGallery?: CustomerGalleryPhoto[];
}

const SORT_LABELS: Record<ReviewSortOption, string> = {
  recent: "Most Recent",
  helpful: "Most Helpful",
  highest: "Highest Rating",
  lowest: "Lowest Rating",
};

export function ProductReviewsSection({
  productId,
  productSlug,
  productName,
  productImage,
  initialSummary = null,
  initialReviews = [],
  initialTotal = 0,
  initialHasMore = false,
  initialGallery = [],
}: ProductReviewsSectionProps) {
  const router = useRouter();
  const { isLoggedIn, isLoading: authLoading } = useAuth();

  const [summary, setSummary] = useState<ProductRatingSummary | null>(initialSummary);
  const [gallery, setGallery] = useState<CustomerGalleryPhoto[]>(initialGallery);
  const [reviews, setReviews] = useState<PublicReviewItem[]>(initialReviews);
  const [total, setTotal] = useState<number>(initialTotal);
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);

  const [sort, setSort] = useState<ReviewSortOption>("recent");
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [withPhotosOnly, setWithPhotosOnly] = useState<boolean>(false);

  const [loadingList, setLoadingList] = useState<boolean>(!initialSummary);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [listError, setListError] = useState<string | null>(null);

  const [eligibility, setEligibility] = useState<ReviewEligibilityResponse | null>(null);
  const [eligibilityLoading, setEligibilityLoading] = useState<boolean>(true);

  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [reportReviewId, setReportReviewId] = useState<string | null>(null);
  const [highlightedReviewId, setHighlightedReviewId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const returnToReviewsUrl = `/product/${encodeURIComponent(productSlug)}#customer-reviews`;

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 3500);
  }, []);

  const fetchReviews = useCallback(
    async (opts: {
      nextPage: number;
      append: boolean;
      nextSort: ReviewSortOption;
      nextStar: number | null;
      nextPhotos: boolean;
      includeSummary?: boolean;
      includeGallery?: boolean;
    }) => {
      if (opts.append) setLoadingMore(true);
      else setLoadingList(true);
      setListError(null);

      try {
        const params = new URLSearchParams({
          page: String(opts.nextPage),
          pageSize: String(REVIEW_PAGE_SIZE_DEFAULT),
          sort: opts.nextSort,
        });
        if (opts.nextStar) params.set("rating", String(opts.nextStar));
        if (opts.nextPhotos) params.set("withPhotos", "1");
        if (opts.includeSummary) params.set("includeSummary", "1");
        if (opts.includeGallery) params.set("includeGallery", "1");

        const res = await fetch(
          `/api/products/${encodeURIComponent(productSlug)}/reviews?${params.toString()}`,
          { credentials: "same-origin" }
        );
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || "Could not load reviews.");
        }

        const incoming: PublicReviewItem[] = Array.isArray(data.reviews) ? data.reviews : [];
        if (opts.append) {
          setReviews((prev) => {
            const seen = new Set(prev.map((r) => r.id));
            return [...prev, ...incoming.filter((r) => !seen.has(r.id))];
          });
        } else {
          setReviews(incoming);
        }
        setTotal(Number(data.pagination?.total || 0));
        setHasMore(Boolean(data.pagination?.hasMore));
        setPage(opts.nextPage);
        if (data.summary) setSummary(data.summary);
        if (Array.isArray(data.gallery)) setGallery(data.gallery);
      } catch (err) {
        setListError(err instanceof Error ? err.message : "Failed to load reviews.");
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [productSlug]
  );

  // Initial client load when no SSR summary was provided, and always load personalized eligibility
  useEffect(() => {
    if (initialSummary) return;
    let active = true;
    (async () => {
      try {
        const params = new URLSearchParams({
          page: "1",
          pageSize: String(REVIEW_PAGE_SIZE_DEFAULT),
          sort: "recent",
          includeSummary: "1",
          includeGallery: "1",
        });
        const res = await fetch(
          `/api/products/${encodeURIComponent(productSlug)}/reviews?${params.toString()}`,
          { credentials: "same-origin" }
        );
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || "Could not load reviews.");
        }
        if (!active) return;
        setReviews(Array.isArray(data.reviews) ? data.reviews : []);
        setTotal(Number(data.pagination?.total || 0));
        setHasMore(Boolean(data.pagination?.hasMore));
        setPage(1);
        if (data.summary) setSummary(data.summary);
        if (Array.isArray(data.gallery)) setGallery(data.gallery);
        setListError(null);
      } catch (err) {
        if (active) {
          setListError(err instanceof Error ? err.message : "Failed to load reviews.");
        }
      } finally {
        if (active) setLoadingList(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [productSlug, initialSummary]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/products/${encodeURIComponent(productSlug)}/reviews/eligibility`,
          { cache: "no-store", credentials: "same-origin" }
        );
        const data = await res.json().catch(() => null);
        if (!active) return;
        if (res.ok && data?.ok) {
          setEligibility({
            authenticated: Boolean(data.authenticated),
            eligible: Boolean(data.eligible),
            reason: data.reason,
            message: data.message,
            variantLabel: data.variantLabel || null,
            existingReview: data.existingReview || null,
          });
        } else {
          setEligibility(null);
        }
      } catch {
        if (active) setEligibility(null);
      } finally {
        if (active) setEligibilityLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authLoading, isLoggedIn, productSlug]);

  // If logged in, refresh review list once so viewerHasVotedHelpful & viewerIsOwner reflect session
  useEffect(() => {
    if (authLoading || !isLoggedIn || !initialSummary || initialReviews.length === 0) return;
    let active = true;
    (async () => {
      try {
        const params = new URLSearchParams({
          page: "1",
          pageSize: String(REVIEW_PAGE_SIZE_DEFAULT),
          sort,
        });
        if (starFilter) params.set("rating", String(starFilter));
        if (withPhotosOnly) params.set("withPhotos", "1");
        const res = await fetch(
          `/api/products/${encodeURIComponent(productSlug)}/reviews?${params.toString()}`,
          { credentials: "same-origin" }
        );
        const data = await res.json().catch(() => null);
        if (!active || !res.ok || !data?.ok) return;
        setReviews(Array.isArray(data.reviews) ? data.reviews : []);
        setTotal(Number(data.pagination?.total || 0));
        setHasMore(Boolean(data.pagination?.hasMore));
      } catch {
        // Non-blocking session hydration
      }
    })();
    return () => {
      active = false;
    };
    // Intentionally triggers only on login resolution
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isLoggedIn]);

  const handleSortChange = (nextSort: ReviewSortOption) => {
    setSort(nextSort);
    fetchReviews({
      nextPage: 1,
      append: false,
      nextSort,
      nextStar: starFilter,
      nextPhotos: withPhotosOnly,
    });
  };

  const handleStarFilterToggle = (star: number | null) => {
    const nextStar = star === starFilter ? null : star;
    setStarFilter(nextStar);
    fetchReviews({
      nextPage: 1,
      append: false,
      nextSort: sort,
      nextStar,
      nextPhotos: withPhotosOnly,
    });
  };

  const handlePhotosFilterToggle = () => {
    const nextPhotos = !withPhotosOnly;
    setWithPhotosOnly(nextPhotos);
    fetchReviews({
      nextPage: 1,
      append: false,
      nextSort: sort,
      nextStar: starFilter,
      nextPhotos,
    });
  };

  const handleClearFilters = () => {
    setStarFilter(null);
    setWithPhotosOnly(false);
    setSort("recent");
    fetchReviews({
      nextPage: 1,
      append: false,
      nextSort: "recent",
      nextStar: null,
      nextPhotos: false,
    });
  };

  const handleJumpToReview = useCallback((reviewId: string) => {
    setHighlightedReviewId(reviewId);
    const el = document.getElementById(`review-${reviewId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setTimeout(() => setHighlightedReviewId((curr) => (curr === reviewId ? null : curr)), 2600);
  }, []);

  const handleToggleHelpful = async (review: PublicReviewItem) => {
    if (!isLoggedIn) {
      router.push(`/login?redirect=${encodeURIComponent(returnToReviewsUrl)}`);
      return;
    }
    if (review.viewerIsOwner) return;

    const wasVoted = review.viewerHasVotedHelpful;
    const prevCount = review.helpfulCount;
    const nextVoted = !wasVoted;
    const nextCount = Math.max(0, prevCount + (nextVoted ? 1 : -1));

    // Optimistic update
    setReviews((prev) =>
      prev.map((r) =>
        r.id === review.id
          ? { ...r, viewerHasVotedHelpful: nextVoted, helpfulCount: nextCount }
          : r
      )
    );

    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(review.id)}/helpful`, {
        method: nextVoted ? "POST" : "DELETE",
        credentials: "same-origin",
      });
      if (res.status === 401) {
        // Roll back & redirect to sign in
        setReviews((prev) =>
          prev.map((r) =>
            r.id === review.id
              ? { ...r, viewerHasVotedHelpful: wasVoted, helpfulCount: prevCount }
              : r
          )
        );
        router.push(`/login?redirect=${encodeURIComponent(returnToReviewsUrl)}`);
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Could not update helpful vote.");
      }
      // Sync authoritative server count
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? {
                ...r,
                viewerHasVotedHelpful: Boolean(data.voted),
                helpfulCount: Number(data.helpfulCount ?? nextCount),
              }
            : r
        )
      );
    } catch {
      // Roll back optimistic state on failure
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? { ...r, viewerHasVotedHelpful: wasVoted, helpfulCount: prevCount }
            : r
        )
      );
      flashNotice("Could not update helpful vote. Please try again.");
    }
  };

  const handleReportClick = (reviewId: string) => {
    if (!isLoggedIn) {
      router.push(`/login?redirect=${encodeURIComponent(returnToReviewsUrl)}`);
      return;
    }
    setReportReviewId(reviewId);
  };

  const handleReviewSaved = (saved: CustomerOwnReview) => {
    setEligibility({
      authenticated: true,
      eligible: false,
      reason: "already_reviewed",
      message: saved.hasPendingEdit
        ? "Your edited review is awaiting approval. Your previously published review remains visible."
        : "Your review is awaiting approval.",
      variantLabel: saved.variantLabel,
      existingReview: saved,
    });
    fetchReviews({
      nextPage: 1,
      append: false,
      nextSort: sort,
      nextStar: starFilter,
      nextPhotos: withPhotosOnly,
      includeSummary: true,
      includeGallery: true,
    });
  };

  const hasFilters = starFilter !== null || withPhotosOnly;
  const reviewCount = summary?.reviewCount || 0;
  const averageRating = summary?.averageRating || 0;
  const existingReview = eligibility?.existingReview || null;

  const renderEligibilityCta = () => {
    if (eligibilityLoading || authLoading) {
      return <div className="h-11 w-44 rounded-xl bg-neutral-200/70 animate-pulse" aria-hidden="true" />;
    }

    if (!eligibility || !eligibility.authenticated || eligibility.reason === "unauthenticated") {
      return (
        <Link
          href={`/login?redirect=${encodeURIComponent(returnToReviewsUrl)}`}
          className="btn-base btn-primary h-11 px-5 text-sm w-full sm:w-auto"
        >
          Sign in to Review
        </Link>
      );
    }

    if (eligibility.eligible) {
      return (
        <button
          type="button"
          onClick={() => setIsFormOpen(true)}
          className="btn-base btn-primary h-11 px-5 text-sm w-full sm:w-auto"
        >
          Write a Review
        </button>
      );
    }

    if (eligibility.reason === "already_reviewed" && existingReview) {
      if (existingReview.status === "pending") {
        return (
          <div className="space-y-2 w-full">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-200 px-3 py-1 text-xs font-bold text-amber-900">
              <ClockIcon size={13} />
              <span>Awaiting Approval</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(true)}
                className="btn-base btn-secondary h-10 px-4 text-xs"
              >
                Edit Your Review
              </button>
              <Link
                href="/account/reviews"
                className="text-xs font-semibold text-neutral-700 underline underline-offset-2 px-2 py-1"
              >
                View in Account
              </Link>
            </div>
          </div>
        );
      }

      if (existingReview.status === "rejected") {
        return (
          <div className="space-y-2.5 w-full">
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-error">
              <strong className="block mb-0.5">Review needs changes</strong>
              <span>{existingReview.moderationReason || "Please revise your review and resubmit."}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(true)}
                className="btn-base btn-primary h-10 px-4 text-xs w-full sm:w-auto"
              >
                Edit &amp; Resubmit
              </button>
              <Link
                href="/account/reviews"
                className="text-xs font-semibold text-neutral-700 underline underline-offset-2 px-2 py-1"
              >
                Manage in My Reviews
              </Link>
            </div>
          </div>
        );
      }

      // Published / approved (or hidden)
      return (
        <div className="space-y-2 w-full">
          {existingReview.hasPendingEdit && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-900">
              <ClockIcon size={12} />
              <span>Edit Awaiting Approval</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsFormOpen(true)}
              className="btn-base btn-secondary h-10 px-4 text-xs"
            >
              Edit Your Review
            </button>
            <button
              type="button"
              onClick={() => {
                if (document.getElementById(`review-${existingReview.id}`)) {
                  handleJumpToReview(existingReview.id);
                } else {
                  router.push("/account/reviews");
                }
              }}
              className="btn-base btn-text text-xs px-2 py-1"
            >
              View Your Review
            </button>
            <Link
              href="/account/reviews"
              className="text-xs font-semibold text-neutral-600 underline underline-offset-2 px-2 py-1 hover:text-neutral-900"
            >
              Manage / Delete
            </Link>
          </div>
        </div>
      );
    }

    // Logged in, not yet eligible (not purchased, not delivered, cancelled, RTO, refunded)
    return (
      <div className="rounded-xl border border-neutral-200 bg-neutral-100/70 px-3.5 py-2.5 text-xs text-neutral-700 leading-relaxed max-w-sm">
        <p>{eligibility.message}</p>
      </div>
    );
  };

  return (
    <section
      id="customer-reviews"
      aria-labelledby="customer-reviews-heading"
      className="mt-12 sm:mt-16 pt-8 sm:pt-10 border-t border-neutral-200 space-y-6 scroll-mt-24"
    >
      {/* Header & Summary Card */}
      <div className="rounded-2xl border border-neutral-200/80 bg-surface p-5 sm:p-6 shadow-card">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* Left: Overall Rating */}
          <div className="md:col-span-5 space-y-4">
            <div className="space-y-1">
              <h2
                id="customer-reviews-heading"
                className="text-xl sm:text-2xl font-black tracking-tight text-neutral-900"
              >
                Customer Reviews
              </h2>
              {reviewCount > 0 ? (
                <div className="flex flex-wrap items-baseline gap-2.5 pt-1">
                  <span className="text-4xl font-black tracking-tight text-neutral-900 tabular-nums">
                    {averageRating.toFixed(1)}
                  </span>
                  <span className="text-sm font-semibold text-neutral-500">/ 5</span>
                  <StarRating rating={averageRating} size={20} className="ml-1" />
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-neutral-500 pt-0.5">
                  No published reviews yet
                </p>
              )}
              {reviewCount > 0 && (
                <p className="text-xs sm:text-sm text-neutral-600">
                  Based on{" "}
                  <strong className="text-neutral-900 tabular-nums">
                    {reviewCount.toLocaleString("en-IN")}
                  </strong>{" "}
                  {reviewCount === 1 ? "review" : "reviews"}
                </p>
              )}
            </div>

            {renderEligibilityCta()}
          </div>

          {/* Right: Interactive Rating Distribution */}
          <div className="md:col-span-7 space-y-2.5">
            {(summary?.distribution || [5, 4, 3, 2, 1].map((star) => ({ star, count: 0, percentage: 0 }))).map(
              (bucket) => {
                const active = starFilter === bucket.star;
                return (
                  <button
                    key={bucket.star}
                    type="button"
                    disabled={reviewCount === 0}
                    onClick={() => handleStarFilterToggle(bucket.star)}
                    aria-pressed={active}
                    className={`w-full flex items-center gap-3 rounded-xl px-2 py-1.5 text-xs transition-colors cursor-pointer disabled:cursor-default ${
                      active
                        ? "bg-primary/15 ring-1 ring-primary/50"
                        : reviewCount > 0
                        ? "hover:bg-neutral-100/80"
                        : ""
                    }`}
                  >
                    <span className="w-14 text-left font-bold text-neutral-800 shrink-0 tabular-nums">
                      {bucket.star} Star{bucket.star === 1 ? "" : "s"}
                    </span>
                    <span className="flex-1 h-2.5 rounded-full bg-neutral-100 overflow-hidden">
                      <span
                        className="block h-full rounded-full transition-all duration-500 ease-out"
                        style={{
                          width: `${bucket.percentage}%`,
                          background: active ? "var(--color-success)" : "#E09A00",
                        }}
                      />
                    </span>
                    <span className="w-10 text-right font-semibold text-neutral-600 tabular-nums shrink-0">
                      {bucket.percentage}%
                    </span>
                  </button>
                );
              }
            )}
          </div>
        </div>
      </div>

      {/* Inline Status Notice */}
      {statusNotice && (
        <div
          role="status"
          className="inline-flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/15 px-3.5 py-2 text-xs font-semibold text-neutral-900"
        >
          <CheckIcon size={14} className="text-success" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Photos from Customers Gallery (hidden when 0 photos) */}
      <CustomerPhotoGallery photos={gallery} onJumpToReview={handleJumpToReview} />

      {/* Controls: Filters & Sorting */}
      {reviewCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Filter Pills */}
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide"
            role="group"
            aria-label="Filter reviews"
          >
            <button
              type="button"
              onClick={handleClearFilters}
              aria-pressed={!hasFilters}
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                !hasFilters
                  ? "bg-neutral-900 text-white border-neutral-900"
                  : "bg-surface text-neutral-700 border-neutral-200 hover:bg-neutral-50"
              }`}
            >
              All Reviews
            </button>
            {[5, 4, 3, 2, 1].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => handleStarFilterToggle(star)}
                aria-pressed={starFilter === star}
                className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  starFilter === star
                    ? "bg-neutral-900 text-white border-neutral-900"
                    : "bg-surface text-neutral-700 border-neutral-200 hover:bg-neutral-50"
                }`}
              >
                {star} ★
              </button>
            ))}
            <button
              type="button"
              onClick={handlePhotosFilterToggle}
              aria-pressed={withPhotosOnly}
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                withPhotosOnly
                  ? "bg-neutral-900 text-white border-neutral-900"
                  : "bg-surface text-neutral-700 border-neutral-200 hover:bg-neutral-50"
              }`}
            >
              With Photos
            </button>
          </div>

          {/* Sort Select */}
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="review-sort-select" className="text-xs font-semibold text-neutral-600">
              Sort by
            </label>
            <select
              id="review-sort-select"
              value={sort}
              onChange={(e) => handleSortChange(e.target.value as ReviewSortOption)}
              className="h-9 rounded-xl border border-neutral-300 bg-surface px-3 text-xs font-semibold text-neutral-900 focus:border-primary focus:ring-2 focus:ring-primary/40 outline-none cursor-pointer"
            >
              {(Object.keys(SORT_LABELS) as ReviewSortOption[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Review Listing States */}
      {loadingList ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading reviews">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-neutral-200/80 bg-surface p-5 space-y-3 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-neutral-200/70" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-32 rounded bg-neutral-200/70" />
                  <div className="h-3 w-24 rounded bg-neutral-200/50" />
                </div>
              </div>
              <div className="h-4 w-48 rounded bg-neutral-200/70" />
              <div className="h-12 w-full rounded bg-neutral-200/50" />
            </div>
          ))}
        </div>
      ) : listError ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50/70 p-6 text-center space-y-3"
        >
          <AlertCircleIcon size={24} className="mx-auto text-error" />
          <p className="text-sm font-bold text-neutral-900">Unable to load reviews</p>
          <p className="text-xs text-neutral-600">{listError}</p>
          <button
            type="button"
            onClick={() =>
              fetchReviews({
                nextPage: 1,
                append: false,
                nextSort: sort,
                nextStar: starFilter,
                nextPhotos: withPhotosOnly,
                includeSummary: true,
                includeGallery: true,
              })
            }
            className="btn-base btn-secondary h-10 px-5 text-xs"
          >
            Try Again
          </button>
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200/80 bg-surface p-8 sm:p-10 text-center space-y-3 shadow-card">
          {hasFilters && reviewCount > 0 ? (
            <>
              <h3 className="text-base font-bold text-neutral-900">
                No matching reviews
              </h3>
              <p className="text-xs sm:text-sm text-neutral-600">
                Try clearing your filters to view all published reviews.
              </p>
              <button
                type="button"
                onClick={handleClearFilters}
                className="btn-base btn-secondary h-10 px-5 text-xs mt-1"
              >
                Clear Filters
              </button>
            </>
          ) : (
            <>
              <div className="flex justify-center" aria-hidden="true">
                <StarRating rating={0} size={26} />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-neutral-900">
                No reviews yet
              </h3>
              <p className="text-xs sm:text-sm text-neutral-600 max-w-md mx-auto">
                Be the first to share your experience with this product.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-neutral-500">
            Showing <strong className="text-neutral-800 tabular-nums">{reviews.length}</strong> of{" "}
            <strong className="text-neutral-800 tabular-nums">{total}</strong>{" "}
            {total === 1 ? "review" : "reviews"}
          </p>

          <div className="space-y-3.5">
            {reviews.map((rev, idx) => (
              <ReviewCard
                key={rev.id}
                review={rev}
                index={idx}
                highlighted={highlightedReviewId === rev.id}
                onToggleHelpful={handleToggleHelpful}
                onReport={handleReportClick}
              />
            ))}
          </div>

          {hasMore && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() =>
                  fetchReviews({
                    nextPage: page + 1,
                    append: true,
                    nextSort: sort,
                    nextStar: starFilter,
                    nextPhotos: withPhotosOnly,
                  })
                }
                className="btn-base btn-secondary h-11 px-6 text-sm w-full sm:w-auto"
              >
                {loadingMore ? "Loading more reviews…" : "Load More Reviews"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Submission / Edit Modal */}
      {isFormOpen && (
        <ReviewFormModal
          product={{
            id: productId,
            slug: productSlug,
            name: productName,
            image: productImage,
            variantLabel: eligibility?.variantLabel || existingReview?.variantLabel || null,
          }}
          existingReview={existingReview}
          onClose={() => setIsFormOpen(false)}
          onSaved={handleReviewSaved}
        />
      )}

      {/* Report Modal */}
      {reportReviewId && (
        <ReviewReportModal
          reviewId={reportReviewId}
          onClose={() => setReportReviewId(null)}
          onSubmitted={() => flashNotice("Report submitted for moderation.")}
        />
      )}
    </section>
  );
}
