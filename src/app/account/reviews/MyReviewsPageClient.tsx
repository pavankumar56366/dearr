"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AccountShell,
  AccountNavigation,
} from "@/components/customer/account";
import {
  AlertCircleIcon,
  CheckIcon,
  ClockIcon,
  EditIcon,
  TrashIcon,
} from "@/components/customer/Icons";
import {
  ReviewFormModal,
  StarRating,
} from "@/components/customer/reviews";
import { useAuth } from "@/context/AuthContext";
import { isUploadPath } from "@/lib/product-image";
import {
  formatReviewDate,
  isPublishedReviewStatus,
  normalizeReviewStatusLabel,
  type CustomerOwnReview,
} from "@/lib/reviews";

export default function MyReviewsPageClient() {
  const router = useRouter();
  const { user, isLoading: authLoading, logout } = useAuth();

  const [reviews, setReviews] = useState<CustomerOwnReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingReview, setEditingReview] = useState<CustomerOwnReview | null>(null);
  const [deletingReview, setDeletingReview] = useState<CustomerOwnReview | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login?redirect=/account/reviews");
    }
  }, [authLoading, user, router]);

  const loadReviews = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/account/reviews", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Could not load your reviews.");
      }
      setReviews(Array.isArray(data.reviews) ? data.reviews : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load your reviews.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/account/reviews", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || "Could not load your reviews.");
        }
        if (active) {
          setReviews(Array.isArray(data.reviews) ? data.reviews : []);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load your reviews.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user]);

  const handleConfirmDelete = async () => {
    if (!deletingReview || isDeleting) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(deletingReview.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Could not delete review.");
      }
      setReviews((prev) => prev.filter((r) => r.id !== deletingReview.id));
      setDeletingReview(null);
      showNotice("Your review was deleted.");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Failed to delete review.");
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmSignOut = async () => {
    try {
      await logout();
    } catch {
      // silent
    }
    setShowSignOutConfirm(false);
    router.push("/login");
  };

  if (authLoading || !user) {
    return (
      <AccountShell>
        <div className="flex gap-8 lg:gap-12 animate-pulse" aria-busy="true">
          <div className="hidden md:block w-56 lg:w-60 shrink-0 h-64 bg-neutral-200/60 rounded-2xl" />
          <div className="flex-1 space-y-4">
            <div className="h-24 bg-neutral-200/60 rounded-2xl" />
            <div className="h-36 bg-neutral-200/60 rounded-2xl" />
          </div>
        </div>
      </AccountShell>
    );
  }

  return (
    <AccountShell>
      {showSignOutConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="reviews-signout-title"
            className="bg-surface rounded-2xl shadow-modal border border-neutral-200 p-6 w-full max-w-sm space-y-4"
          >
            <div>
              <h3 id="reviews-signout-title" className="text-lg font-bold text-neutral-900">
                Sign Out?
              </h3>
              <p className="text-sm text-neutral-500 mt-1">
                You&apos;ll need to log in again to manage your reviews.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={confirmSignOut}
                className="btn-base btn-destructive flex-1 h-11 text-sm"
              >
                Sign Out
              </button>
              <button
                type="button"
                onClick={() => setShowSignOutConfirm(false)}
                className="btn-base btn-secondary flex-1 h-11 text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingReview && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-neutral-900/45 backdrop-blur-xs">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-review-title"
            className="bg-surface rounded-2xl shadow-modal border border-neutral-200 p-6 w-full max-w-sm space-y-4"
          >
            <div>
              <h3 id="delete-review-title" className="text-base font-bold text-neutral-900">
                Delete this review?
              </h3>
              <p className="text-xs text-neutral-600 mt-1 leading-relaxed">
                This will remove your review and any uploaded photos for{" "}
                <strong>{deletingReview.productName}</strong>. You can write a new review later if your order remains eligible.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingReview(null)}
                className="btn-base btn-secondary flex-1 h-10 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="btn-base btn-destructive flex-1 h-10 text-xs"
              >
                {isDeleting ? "Deleting…" : "Delete Review"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-8 lg:gap-12">
        <div className="hidden md:block w-56 lg:w-60 shrink-0">
          <AccountNavigation onSignOut={() => setShowSignOutConfirm(true)} />
        </div>

        <div className="flex-1 min-w-0 space-y-5">
          <div className="md:hidden">
            <AccountNavigation onSignOut={() => setShowSignOutConfirm(true)} />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-neutral-900">
                My Reviews
              </h1>
              <p className="text-xs sm:text-sm text-neutral-500 mt-0.5">
                Track approval status, edit your reviews, and see replies from Dearr.
              </p>
            </div>
          </div>

          {notice && (
            <div
              role="status"
              className="inline-flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/15 px-3.5 py-2 text-xs font-semibold text-neutral-900"
            >
              <CheckIcon size={14} className="text-success" />
              <span>{notice}</span>
            </div>
          )}

          {loading ? (
            <div className="space-y-3 animate-pulse" aria-busy="true">
              {[1, 2].map((i) => (
                <div key={i} className="h-36 rounded-2xl bg-neutral-200/60" />
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50/70 p-6 text-center space-y-3"
            >
              <AlertCircleIcon size={24} className="mx-auto text-error" />
              <p className="text-sm font-bold text-neutral-900">Unable to load reviews</p>
              <p className="text-xs text-neutral-600">{error}</p>
              <button
                type="button"
                onClick={loadReviews}
                className="btn-base btn-secondary h-10 px-5 text-xs"
              >
                Try Again
              </button>
            </div>
          ) : reviews.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 bg-surface p-8 sm:p-10 text-center space-y-3 shadow-card">
              <div className="flex justify-center" aria-hidden="true">
                <StarRating rating={0} size={26} />
              </div>
              <h2 className="text-base font-bold text-neutral-900">No reviews submitted yet</h2>
              <p className="text-xs sm:text-sm text-neutral-600 max-w-sm mx-auto">
                Once an order is delivered, you can share a review directly from your order details page.
              </p>
              <Link
                href="/account/orders"
                className="btn-base btn-primary h-10 px-5 text-xs mt-1"
              >
                View My Orders
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {reviews.map((review) => {
                const isLive = isPublishedReviewStatus(review.status);
                const statusBadgeClass = isLive
                  ? "bg-primary/15 text-success border-primary/40"
                  : review.status === "rejected"
                  ? "bg-red-50 text-error border-red-200"
                  : review.status === "hidden"
                  ? "bg-neutral-100 text-neutral-700 border-neutral-300"
                  : "bg-amber-50 text-amber-900 border-amber-200";

                const productHref =
                  review.productAvailable && review.productSlug
                    ? `/product/${review.productSlug}`
                    : null;

                return (
                  <article
                    key={review.id}
                    className="rounded-2xl border border-neutral-200 bg-surface p-4 sm:p-5 shadow-card space-y-3.5"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-neutral-100 border border-neutral-200 shrink-0">
                        <Image
                          src={review.productImage || "/product-samples/1.jpeg"}
                          alt={review.productName}
                          fill
                          unoptimized={isUploadPath(review.productImage || "")}
                          sizes="64px"
                          className="object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {productHref ? (
                            <Link
                              href={productHref}
                              className="text-sm font-bold text-neutral-900 hover:underline line-clamp-1"
                            >
                              {review.productName}
                            </Link>
                          ) : (
                            <span className="text-sm font-bold text-neutral-700 line-clamp-1">
                              {review.productName}
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${statusBadgeClass}`}
                          >
                            {normalizeReviewStatusLabel(review.status)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                          <StarRating rating={review.rating} size={13} />
                          <span>·</span>
                          <span>{formatReviewDate(review.createdAt)}</span>
                          {review.editedAt && <span className="italic">(Edited)</span>}
                          {review.variantLabel && (
                            <>
                              <span>·</span>
                              <span className="truncate">{review.variantLabel}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {review.hasPendingEdit && (
                      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <ClockIcon size={14} className="shrink-0" />
                        <span>
                          Your edited review is awaiting approval. Your previously published version remains live.
                        </span>
                      </div>
                    )}

                    {(review.status === "rejected" || review.status === "hidden") &&
                      review.moderationReason && (
                        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-error">
                          <strong>Moderation feedback:</strong> {review.moderationReason}
                        </div>
                      )}

                    <div className="space-y-1">
                      {review.title && (
                        <h3 className="text-sm font-bold text-neutral-900 break-words">
                          {review.title}
                        </h3>
                      )}
                      <p className="text-sm text-neutral-700 whitespace-pre-line break-words leading-relaxed">
                        {review.description}
                      </p>
                    </div>

                    {review.images.length > 0 && (
                      <div className="flex items-center flex-wrap gap-2">
                        {review.images.map((img) => (
                          <div
                            key={img.id}
                            className="w-16 h-16 rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={img.thumbUrl}
                              alt={img.altText}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {review.reply && (
                      <div className="rounded-xl border border-primary/35 bg-primary/8 p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-neutral-900">Official Dearr Reply</span>
                          <span className="text-neutral-500">
                            {formatReviewDate(review.reply.updatedAt)}
                          </span>
                        </div>
                        <p className="text-neutral-700 whitespace-pre-line break-words">
                          {review.reply.body}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingReview(review)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 cursor-pointer"
                        >
                          <EditIcon size={13} />
                          {review.status === "rejected" ? "Edit & Resubmit" : "Edit"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingReview(review)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-error hover:bg-red-50 cursor-pointer"
                        >
                          <TrashIcon size={13} />
                          Delete
                        </button>
                      </div>
                      {productHref && (
                        <Link
                          href={`${productHref}#customer-reviews`}
                          className="text-xs font-semibold text-neutral-700 hover:underline underline-offset-2"
                        >
                          View Product →
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {editingReview && (
        <ReviewFormModal
          product={{
            id: editingReview.productId,
            slug: editingReview.productSlug || editingReview.productId,
            name: editingReview.productName,
            image: editingReview.productImage,
            variantLabel: editingReview.variantLabel,
          }}
          existingReview={editingReview}
          onClose={() => setEditingReview(null)}
          onSaved={(saved) => {
            setReviews((prev) =>
              prev.map((r) => (r.id === saved.id ? saved : r))
            );
            showNotice(
              saved.hasPendingEdit
                ? "Edit submitted for approval."
                : "Review updated and sent for approval."
            );
          }}
        />
      )}
    </AccountShell>
  );
}
