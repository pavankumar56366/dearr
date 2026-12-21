"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { isUploadPath } from "@/lib/product-image";
import {
  formatReviewDate,
  isPublishedReviewStatus,
  normalizeReviewStatusLabel,
  type AdminCustomerReviewSummary,
  type AdminReviewDashboardStats,
  type CustomerReviewStatus,
} from "@/lib/reviews";
import {
  AlertCircleIcon,
  BanIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  EyeIcon,
  ImageIcon,
  SearchIcon,
  ShieldAlertIcon,
  StarIcon,
  Trash2Icon,
  XIcon,
} from "../AdminIcons";

interface CustomerReviewsModerationPanelProps {
  draftSelectedKeys: string[];
  onToggleHomepageSelect: (reviewId: string) => void;
  onDataMutated?: () => void;
}

const DEFAULT_STATS: AdminReviewDashboardStats = {
  totalReviews: 0,
  publishedReviews: 0,
  pendingReviews: 0,
  rejectedReviews: 0,
  hiddenReviews: 0,
  flaggedReviews: 0,
  reportedReviews: 0,
  reviewsWithPhotos: 0,
  pendingEdits: 0,
  averagePublishedRating: 0,
};

function statusPillClasses(status: CustomerReviewStatus): string {
  if (isPublishedReviewStatus(status)) {
    return "bg-emerald-50 text-emerald-800 border-emerald-200";
  }
  switch (status) {
    case "pending":
      return "bg-amber-50 text-amber-900 border-amber-200";
    case "rejected":
      return "bg-rose-50 text-rose-800 border-rose-200";
    case "hidden":
      return "bg-neutral-100 text-neutral-700 border-neutral-300";
    case "flagged":
      return "bg-purple-50 text-purple-800 border-purple-200";
    default:
      return "bg-neutral-100 text-neutral-700 border-neutral-200";
  }
}

export function CustomerReviewsModerationPanel({
  draftSelectedKeys,
  onToggleHomepageSelect,
  onDataMutated,
}: CustomerReviewsModerationPanelProps) {
  const [reviews, setReviews] = useState<AdminCustomerReviewSummary[]>([]);
  const [stats, setStats] = useState<AdminReviewDashboardStats>(DEFAULT_STATS);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;

  const [search, setSearch] = useState("");
  const [productFilter, setProductFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [ratingFilter, setRatingFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [reportedOnly, setReportedOnly] = useState(false);
  const [withPhotosOnly, setWithPhotosOnly] = useState(false);
  const [pendingEditsOnly, setPendingEditsOnly] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [actionModal, setActionModal] = useState<{
    review: AdminCustomerReviewSummary;
    action: "reject" | "hide" | "reject_edit";
  } | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AdminCustomerReviewSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const fetchList = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(pageSize),
        });
        if (search.trim()) params.set("search", search.trim());
        if (productFilter.trim()) params.set("product", productFilter.trim());
        if (customerFilter.trim()) params.set("customer", customerFilter.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (ratingFilter !== "ALL") params.set("rating", ratingFilter);
        if (dateFrom) params.set("dateFrom", dateFrom);
        if (dateTo) params.set("dateTo", dateTo);
        if (reportedOnly) params.set("reportedOnly", "true");
        if (withPhotosOnly) params.set("withPhotosOnly", "true");
        if (pendingEditsOnly) params.set("pendingEditsOnly", "true");

        const res = await fetch(`/api/admin/reviews?${params.toString()}`, {
          cache: "no-store",
          credentials: "same-origin",
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || "Failed to load reviews.");
        }
        setReviews(Array.isArray(data.reviews) ? data.reviews : []);
        if (data.stats) setStats(data.stats);
        setTotal(Number(data.pagination?.total || 0));
        setTotalPages(Math.max(1, Number(data.pagination?.totalPages || 1)));
        setPage(targetPage);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load reviews.");
      } finally {
        setLoading(false);
      }
    },
    [
      search,
      productFilter,
      customerFilter,
      statusFilter,
      ratingFilter,
      dateFrom,
      dateTo,
      reportedOnly,
      withPhotosOnly,
      pendingEditsOnly,
    ]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchList(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchList]);

  const handleResetFilters = () => {
    setSearch("");
    setProductFilter("");
    setCustomerFilter("");
    setStatusFilter("ALL");
    setRatingFilter("ALL");
    setDateFrom("");
    setDateTo("");
    setReportedOnly(false);
    setWithPhotosOnly(false);
    setPendingEditsOnly(false);
  };

  const runModerationAction = async (
    reviewId: string,
    payload: { action: string; reason?: string },
    successText: string
  ) => {
    setBusyId(reviewId);
    try {
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Moderation action failed.");
      }
      showToast(successText);
      setActionModal(null);
      setActionReason("");
      await fetchList(page);
      onDataMutated?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Could not delete review.");
      }
      setDeleteTarget(null);
      showToast("Review deleted and audit logged.");
      await fetchList(page);
      onDataMutated?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete review.");
    } finally {
      setBusyId(null);
    }
  };

  const hasActiveFilters =
    Boolean(search.trim()) ||
    Boolean(productFilter.trim()) ||
    Boolean(customerFilter.trim()) ||
    statusFilter !== "ALL" ||
    ratingFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    reportedOnly ||
    withPhotosOnly ||
    pendingEditsOnly;

  return (
    <div className="space-y-5">
      {toast && (
        <div
          role="status"
          className="inline-flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/20 px-4 py-2 text-xs font-bold text-neutral-900"
        >
          <CheckIcon size={14} className="text-success" />
          <span>{toast}</span>
        </div>
      )}

      {/* 7 Dashboard Statistics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        {[
          { label: "Total", value: stats.totalReviews, tone: "text-neutral-900" },
          { label: "Published", value: stats.publishedReviews, tone: "text-emerald-700" },
          { label: "Pending", value: stats.pendingReviews, tone: "text-amber-700" },
          { label: "Rejected", value: stats.rejectedReviews, tone: "text-rose-700" },
          { label: "Reported", value: stats.reportedReviews, tone: "text-purple-700" },
          {
            label: "Avg Rating",
            value: stats.publishedReviews > 0 ? stats.averagePublishedRating.toFixed(1) : "—",
            tone: "text-amber-800",
          },
          { label: "With Photos", value: stats.reviewsWithPhotos, tone: "text-blue-700" },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-neutral-200/80 bg-surface p-3.5 shadow-2xs"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
              {card.label}
            </p>
            <p className={`text-xl font-black mt-1 tabular-nums ${card.tone}`}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-2xl border border-neutral-200/80 bg-surface p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <SearchIcon
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, text, product, customer…"
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-neutral-200 text-xs text-neutral-900 focus:border-primary focus:ring-2 focus:ring-primary/30 outline-none"
            />
          </div>
          <input
            type="text"
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            placeholder="Filter by product name/slug"
            className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs text-neutral-900 focus:border-primary focus:ring-2 focus:ring-primary/30 outline-none"
          />
          <input
            type="text"
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            placeholder="Filter by customer name/email"
            className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs text-neutral-900 focus:border-primary focus:ring-2 focus:ring-primary/30 outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="h-10 px-2.5 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-800 bg-white focus:border-primary outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="published">Published</option>
              <option value="rejected">Rejected</option>
              <option value="hidden">Hidden</option>
              <option value="flagged">Flagged</option>
            </select>
            <select
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value)}
              aria-label="Filter by rating"
              className="h-10 px-2.5 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-800 bg-white focus:border-primary outline-none"
            >
              <option value="ALL">All Ratings</option>
              {[5, 4, 3, 2, 1].map((s) => (
                <option key={s} value={String(s)}>
                  {s} Star{s === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-neutral-600">
              <span>From</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-8 px-2 rounded-lg border border-neutral-200 text-xs text-neutral-900"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-neutral-600">
              <span>To</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-8 px-2 rounded-lg border border-neutral-200 text-xs text-neutral-900"
              />
            </label>
            <button
              type="button"
              onClick={() => setReportedOnly((v) => !v)}
              aria-pressed={reportedOnly}
              className={`h-8 px-3 rounded-full text-xs font-bold border cursor-pointer ${
                reportedOnly
                  ? "bg-purple-700 text-white border-purple-700"
                  : "bg-white text-neutral-700 border-neutral-200"
              }`}
            >
              Reported ({stats.reportedReviews})
            </button>
            <button
              type="button"
              onClick={() => setWithPhotosOnly((v) => !v)}
              aria-pressed={withPhotosOnly}
              className={`h-8 px-3 rounded-full text-xs font-bold border cursor-pointer ${
                withPhotosOnly
                  ? "bg-blue-700 text-white border-blue-700"
                  : "bg-white text-neutral-700 border-neutral-200"
              }`}
            >
              With Photos ({stats.reviewsWithPhotos})
            </button>
            <button
              type="button"
              onClick={() => setPendingEditsOnly((v) => !v)}
              aria-pressed={pendingEditsOnly}
              className={`h-8 px-3 rounded-full text-xs font-bold border cursor-pointer ${
                pendingEditsOnly
                  ? "bg-amber-600 text-white border-amber-600"
                  : "bg-white text-neutral-700 border-neutral-200"
              }`}
            >
              Pending Edits ({stats.pendingEdits})
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-bold text-neutral-700 underline underline-offset-2 cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Policy Reminder */}
      <p className="text-[11px] text-neutral-500">
        Admins can approve, reject (with a reason), hide, restore, delete, and post official replies. Customer text and star ratings cannot be modified silently, and honest negative reviews should not be rejected.
      </p>

      {/* Responsive Table (local horizontal scroll boundary) */}
      <div className="rounded-2xl border border-neutral-200/80 bg-surface shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-neutral-500" aria-busy="true">
            Loading customer reviews…
          </div>
        ) : error ? (
          <div role="alert" className="p-8 text-center space-y-2">
            <AlertCircleIcon size={22} className="mx-auto text-error" />
            <p className="text-xs font-bold text-neutral-900">{error}</p>
            <button
              type="button"
              onClick={() => fetchList(page)}
              className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : reviews.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500 space-y-2">
            <p className="font-bold text-neutral-800">No reviews match these filters.</p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="underline font-semibold text-neutral-800 cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50/90 border-b border-neutral-200 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">Rating</th>
                  <th className="py-3 px-3">Review Preview</th>
                  <th className="py-3 px-3 text-center">Photos</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {reviews.map((rev) => {
                  const isFeatured = draftSelectedKeys.includes(`customer:${rev.id}`);
                  const isLive = isPublishedReviewStatus(rev.status);
                  const isBusy = busyId === rev.id;

                  return (
                    <tr key={rev.id} className="hover:bg-neutral-50/60 align-top">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5 min-w-[160px] max-w-[220px]">
                          <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-neutral-100 border border-neutral-200 shrink-0">
                            <Image
                              src={rev.productImage || "/product-samples/1.jpeg"}
                              alt={rev.productName}
                              fill
                              unoptimized={isUploadPath(rev.productImage || "")}
                              sizes="40px"
                              className="object-cover"
                            />
                          </div>
                          <span className="font-semibold text-neutral-900 line-clamp-2">
                            {rev.productName}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3 min-w-[120px]">
                        <p className="font-bold text-neutral-900">{rev.customerName}</p>
                        {rev.customerEmail && (
                          <p className="text-[11px] text-neutral-500 truncate max-w-[150px]">
                            {rev.customerEmail}
                          </p>
                        )}
                        {rev.verifiedPurchase && (
                          <span className="inline-block mt-0.5 text-[10px] font-bold text-emerald-700">
                            Verified
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-bold text-neutral-900 tabular-nums">
                          <StarIcon size={13} className="text-amber-500" />
                          {rev.rating}
                        </span>
                      </td>

                      <td className="py-3 px-3 max-w-[260px]">
                        {rev.title && (
                          <p className="font-bold text-neutral-900 line-clamp-1">{rev.title}</p>
                        )}
                        <p className="text-neutral-600 line-clamp-2">{rev.comment}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {rev.hasPendingEdit && (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                              <ClockIcon size={10} /> Pending Edit
                            </span>
                          )}
                          {rev.openReportCount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-900">
                              <ShieldAlertIcon size={10} /> {rev.openReportCount} Report{rev.openReportCount === 1 ? "" : "s"}
                            </span>
                          )}
                          {rev.hasReply && (
                            <span className="inline-flex items-center rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-bold text-neutral-900">
                              Replied
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        {rev.imageCount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800 border border-blue-200">
                            <ImageIcon size={12} />
                            {rev.imageCount}
                          </span>
                        ) : (
                          <span className="text-neutral-400">0</span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap text-neutral-600 font-mono text-[11px]">
                        {formatReviewDate(rev.createdAt)}
                      </td>

                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${statusPillClasses(
                            rev.status
                          )}`}
                        >
                          {normalizeReviewStatusLabel(rev.status)}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/admin/reviews/${encodeURIComponent(rev.id)}`}
                            title="View full review, images, reports & reply"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-100"
                          >
                            <EyeIcon size={14} />
                          </Link>

                          {!isLive && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runModerationAction(
                                  rev.id,
                                  { action: rev.status === "hidden" ? "restore" : "approve" },
                                  "Review published."
                                )
                              }
                              title="Approve & publish"
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircleIcon size={14} />
                            </button>
                          )}

                          {rev.hasPendingEdit && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runModerationAction(
                                  rev.id,
                                  { action: "approve_edit" },
                                  "Pending edit approved and published."
                                )
                              }
                              title="Approve pending edit"
                              className="px-2 h-8 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              Approve Edit
                            </button>
                          )}

                          {rev.status !== "rejected" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setActionReason("");
                                setActionModal({ review: rev, action: "reject" });
                              }}
                              title="Reject with reason"
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                            >
                              <BanIcon size={14} />
                            </button>
                          )}

                          {isLive && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setActionReason("");
                                setActionModal({ review: rev, action: "hide" });
                              }}
                              title="Hide review"
                              className="px-2 h-8 rounded-lg border border-neutral-300 bg-white text-neutral-700 text-[10px] font-bold hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
                            >
                              Hide
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onToggleHomepageSelect(rev.id)}
                            title={isFeatured ? "Remove from Homepage" : "Feature on Homepage"}
                            className={`px-2 h-8 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              isFeatured
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                            }`}
                          >
                            {isFeatured ? "On Home" : "+ Home"}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteTarget(rev)}
                            title="Delete review"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2Icon size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && total > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-neutral-100 bg-neutral-50/50 text-xs">
            <span className="text-neutral-600">
              Showing <strong className="text-neutral-900">{reviews.length}</strong> of{" "}
              <strong className="text-neutral-900">{total}</strong> reviews
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => fetchList(page - 1)}
                className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white font-semibold disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="font-bold text-neutral-800 tabular-nums">
                Page {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => fetchList(page + 1)}
                className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Reject / Hide Reason Modal */}
      {actionModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs"
          onClick={() => setActionModal(null)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-2xl border border-neutral-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-neutral-900">
                {actionModal.action === "reject"
                  ? "Reject Review"
                  : actionModal.action === "reject_edit"
                  ? "Reject Pending Edit"
                  : "Hide Review"}
              </h3>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-lg hover:bg-neutral-100 flex items-center justify-center cursor-pointer"
              >
                <XIcon size={16} />
              </button>
            </div>
            <p className="text-xs text-neutral-600">
              {actionModal.action === "hide"
                ? "Hidden reviews no longer contribute to product ratings or appear publicly. Optionally explain why:"
                : "Explain what needs to change (visible to the customer so they can revise and resubmit):"}
            </p>
            <textarea
              rows={3}
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Moderation reason…"
              className="w-full rounded-xl border border-neutral-300 p-3 text-xs text-neutral-900 focus:border-primary focus:ring-2 focus:ring-primary/30 outline-none resize-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  busyId === actionModal.review.id ||
                  (actionModal.action !== "hide" && actionReason.trim().length < 3)
                }
                onClick={() =>
                  runModerationAction(
                    actionModal.review.id,
                    { action: actionModal.action, reason: actionReason.trim() },
                    actionModal.action === "reject"
                      ? "Review rejected with feedback."
                      : "Review hidden."
                  )
                }
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-surface rounded-2xl border border-neutral-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-base font-bold text-neutral-900">Delete review permanently?</h3>
              <p className="text-xs text-neutral-600 mt-1">
                This removes <strong>{deleteTarget.customerName}</strong>&apos;s review and its uploaded images from the storefront and records an audit log entry.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {busyId === deleteTarget.id ? "Deleting…" : "Delete Review"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
