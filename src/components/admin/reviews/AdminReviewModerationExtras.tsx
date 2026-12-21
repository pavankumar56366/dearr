"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  REVIEW_REPORT_REASON_LABELS,
  formatReviewDate,
  isPublishedReviewStatus,
  type AdminReviewModerationLogItem,
  type AdminReviewReportItem,
  type PublicReviewImage,
  type PublicReviewReply,
  type ReviewPendingEditSnapshot,
} from "@/lib/reviews";
import { ReviewLightbox } from "@/components/customer/reviews/ReviewLightbox";
import {
  CheckCircleIcon,
  ClockIcon,
  ShieldAlertIcon,
  Trash2Icon,
} from "../AdminIcons";

interface AdminReviewDetailData {
  id: string;
  status: string;
  rating: number;
  title: string;
  comment: string;
  moderationReason?: string | null;
  hasPendingEdit?: boolean;
  pendingEdit?: ReviewPendingEditSnapshot | null;
  images?: Array<
    PublicReviewImage & {
      moderationStatus: string;
      isPendingRevision: boolean;
      sizeBytes: number;
    }
  >;
  reports?: AdminReviewReportItem[];
  reply?: (PublicReviewReply & { adminName: string | null }) | null;
  moderationLogs?: AdminReviewModerationLogItem[];
}

interface AdminReviewModerationExtrasProps {
  review: AdminReviewDetailData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function AdminReviewModerationExtras({
  review,
  onRefresh,
  onToast,
}: AdminReviewModerationExtrasProps) {
  const router = useRouter();
  const [replyText, setReplyText] = useState(review.reply?.body || "");
  const [savingReply, setSavingReply] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rejectEditReason, setRejectEditReason] = useState("");
  const [showRejectEdit, setShowRejectEdit] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const images = review.images || [];
  const reports = review.reports || [];
  const logs = review.moderationLogs || [];
  const openReports = reports.filter((r) => r.status === "open");

  const runAction = async (
    payload: { action: string; reason?: string },
    successMsg: string
  ) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(review.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Moderation action failed.");
      }
      onToast(successMsg);
      setShowRejectEdit(false);
      setRejectEditReason("");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || savingReply) return;
    setSavingReply(true);
    try {
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(review.id)}/reply`, {
        method: review.reply ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ body: replyText.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Failed to save official reply.");
      }
      onToast("Official Dearr reply saved.");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to save reply.");
    } finally {
      setSavingReply(false);
    }
  };

  const handleDeleteReply = async () => {
    setSavingReply(true);
    try {
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(review.id)}/reply`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Failed to delete official reply.");
      }
      setReplyText("");
      onToast("Official reply removed.");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to remove reply.");
    } finally {
      setSavingReply(false);
    }
  };

  const handleDeleteReview = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(review.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Failed to delete review.");
      }
      onToast("Review deleted.");
      router.replace("/admin/reviews");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Delete failed.");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 mt-6">
      {/* Quick Lifecycle Bar (Hide / Restore / Delete) */}
      <div className="rounded-2xl border border-neutral-200 bg-surface p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <span className="text-xs font-bold text-neutral-700">
          Additional Moderation Controls
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {isPublishedReviewStatus(review.status) ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction({ action: "hide" }, "Review hidden from storefront.")}
              className="px-3 py-1.5 rounded-xl border border-neutral-300 bg-white text-xs font-semibold text-neutral-800 hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
            >
              Hide Review
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction({ action: "restore" }, "Review restored and published.")}
              className="px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
            >
              Restore &amp; Publish
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowDeleteConfirm(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
          >
            <Trash2Icon size={13} />
            Delete Review
          </button>
        </div>
      </div>

      {/* Pending Edit Review Card */}
      {review.hasPendingEdit && review.pendingEdit && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <ClockIcon size={16} />
            <span>Pending Customer Edit Awaiting Approval</span>
          </div>
          <p className="text-xs text-amber-900/90">
            The previously published review remains visible on the storefront until you approve or reject this revision.
          </p>
          <div className="rounded-xl bg-white border border-amber-200 p-3.5 text-xs space-y-1.5">
            <p className="font-bold text-neutral-900">
              Proposed Rating: {review.pendingEdit.rating} / 5
            </p>
            {review.pendingEdit.title && (
              <p className="font-semibold text-neutral-800">{review.pendingEdit.title}</p>
            )}
            <p className="text-neutral-700 whitespace-pre-line">{review.pendingEdit.description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction({ action: "approve_edit" }, "Pending edit approved and published.")
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-neutral-900 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <CheckCircleIcon size={14} /> Approve Edit
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowRejectEdit((v) => !v)}
              className="px-4 py-2 rounded-xl border border-rose-300 bg-white text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Reject Edit
            </button>
          </div>
          {showRejectEdit && (
            <div className="space-y-2 pt-2">
              <textarea
                rows={2}
                value={rejectEditReason}
                onChange={(e) => setRejectEditReason(e.target.value)}
                placeholder="Reason for rejecting this edit (visible to customer)…"
                className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-xs"
              />
              <button
                type="button"
                disabled={busy || rejectEditReason.trim().length < 3}
                onClick={() =>
                  runAction(
                    { action: "reject_edit", reason: rejectEditReason.trim() },
                    "Pending edit rejected; original review kept live."
                  )
                }
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                Confirm Reject Edit
              </button>
            </div>
          )}
        </div>
      )}

      {/* Uploaded Customer Images */}
      <div className="rounded-2xl border border-neutral-200 bg-surface p-5 space-y-3 shadow-2xs">
        <h3 className="text-sm font-bold text-neutral-900">
          Customer Uploaded Images ({images.length})
        </h3>
        {images.length === 0 ? (
          <p className="text-xs text-neutral-500">No photos attached to this review.</p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {images.map((img, idx) => (
              <button
                key={img.id}
                type="button"
                onClick={() => setLightboxIdx(idx)}
                className="group relative w-24 h-24 rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100 cursor-pointer"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.thumbUrl}
                  alt={img.altText}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
                <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                  {img.isPendingRevision ? "rev" : img.moderationStatus}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Customer Reports */}
      <div className="rounded-2xl border border-neutral-200 bg-surface p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
            <ShieldAlertIcon size={16} className="text-purple-700" />
            Customer Reports ({reports.length})
          </h3>
          {openReports.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction({ action: "resolve_reports" }, "Open reports marked reviewed.")
                }
                className="px-3 py-1 rounded-lg bg-purple-600 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                Mark Reviewed
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction({ action: "dismiss_reports" }, "Open reports dismissed.")
                }
                className="px-3 py-1 rounded-lg border border-neutral-300 bg-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Dismiss All
              </button>
            </div>
          )}
        </div>
        {reports.length === 0 ? (
          <p className="text-xs text-neutral-500">No reports filed on this review.</p>
        ) : (
          <ul className="divide-y divide-neutral-100 text-xs">
            {reports.map((rep) => (
              <li key={rep.id} className="py-2.5 space-y-0.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-neutral-900">
                    {REVIEW_REPORT_REASON_LABELS[rep.reason] || rep.reason}
                  </span>
                  <span className="text-[10px] font-bold uppercase text-neutral-500">
                    {rep.status} · {formatReviewDate(rep.createdAt)}
                  </span>
                </div>
                {rep.details && <p className="text-neutral-600">{rep.details}</p>}
                <p className="text-[11px] text-neutral-400">Reported by {rep.reporterName}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Official Dearr Reply */}
      <div className="rounded-2xl border border-neutral-200 bg-surface p-5 space-y-3 shadow-2xs">
        <h3 className="text-sm font-bold text-neutral-900">Official Dearr Reply</h3>
        <form onSubmit={handleSaveReply} className="space-y-3">
          <textarea
            rows={3}
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            maxLength={1500}
            placeholder="Write a helpful public response on behalf of Dearr…"
            className="w-full rounded-xl border border-neutral-300 p-3 text-xs text-neutral-900 focus:border-primary focus:ring-2 focus:ring-primary/30 outline-none resize-y"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-neutral-500 tabular-nums">
              {replyText.length} / 1500
            </span>
            <div className="flex items-center gap-2">
              {review.reply && (
                <button
                  type="button"
                  disabled={savingReply}
                  onClick={handleDeleteReply}
                  className="px-3 py-1.5 rounded-xl border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                >
                  Remove Reply
                </button>
              )}
              <button
                type="submit"
                disabled={savingReply || replyText.trim().length < 2}
                className="px-4 py-1.5 rounded-xl bg-primary text-neutral-900 text-xs font-bold hover:bg-primary-hover cursor-pointer disabled:opacity-50"
              >
                {savingReply ? "Saving…" : review.reply ? "Update Reply" : "Post Reply"}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Moderation Audit Log */}
      {logs.length > 0 && (
        <div className="rounded-2xl border border-neutral-200 bg-surface p-5 space-y-3 shadow-2xs">
          <h3 className="text-sm font-bold text-neutral-900">Moderation Audit History</h3>
          <ul className="divide-y divide-neutral-100 text-xs">
            {logs.map((entry) => (
              <li key={entry.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <span className="font-bold text-neutral-900">{entry.action}</span>
                  {entry.previousStatus && entry.nextStatus && entry.previousStatus !== entry.nextStatus && (
                    <span className="text-neutral-500">
                      {" "}({entry.previousStatus} → {entry.nextStatus})
                    </span>
                  )}
                  {entry.reason && <p className="text-neutral-600 mt-0.5">{entry.reason}</p>}
                </div>
                <span className="text-[11px] text-neutral-400 font-mono shrink-0">
                  {entry.actorName ? `${entry.actorName} · ` : ""}
                  {formatReviewDate(entry.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showDeleteConfirm && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs"
          onClick={() => setShowDeleteConfirm(false)}
        >
          <div
            className="w-full max-w-sm bg-surface rounded-2xl border border-neutral-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-neutral-900">Delete review?</h3>
            <p className="text-xs text-neutral-600">
              This will remove the review and delete its uploaded photos permanently from storage.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteReview}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {busy ? "Deleting…" : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {lightboxIdx !== null && (
        <ReviewLightbox
          images={images.map((img) => ({
            id: img.id,
            url: img.url,
            altText: img.altText,
          }))}
          activeIndex={lightboxIdx}
          onChangeIndex={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}
    </div>
  );
}
