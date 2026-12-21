"use client";

import React, { useEffect, useRef, useState } from "react";
import { CloseIcon, AlertCircleIcon, CheckIcon } from "@/components/customer/Icons";
import {
  REVIEW_REPORT_REASONS,
  REVIEW_REPORT_REASON_LABELS,
  type ReviewReportReason,
} from "@/lib/reviews";

interface ReviewReportModalProps {
  reviewId: string;
  onClose: () => void;
  onSubmitted?: () => void;
}

export function ReviewReportModal({
  reviewId,
  onClose,
  onSubmitted,
}: ReviewReportModalProps) {
  const [reason, setReason] = useState<ReviewReportReason>("spam");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prev?.focus?.();
    };
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ reason, details: details.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.error || "Could not submit your report. Please try again.");
        return;
      }
      setSuccess(true);
      onSubmitted?.();
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-review-title"
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-neutral-900/50 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-surface rounded-t-3xl sm:rounded-2xl border border-neutral-200 shadow-modal overflow-hidden max-h-[90dvh] flex flex-col animate-slide-up sm:animate-in sm:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
          <h3 id="report-review-title" className="text-base font-bold text-neutral-900">
            Report Review
          </h3>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="w-9 h-9 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 cursor-pointer"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        {success ? (
          <div className="p-6 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-full bg-primary/20 text-success flex items-center justify-center">
              <CheckIcon size={24} />
            </div>
            <p className="text-sm font-bold text-neutral-900">Thank you for letting us know</p>
            <p className="text-xs text-neutral-600">
              Our moderation team will review this report shortly.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="btn-base btn-primary w-full mt-2 text-sm"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
            <fieldset className="space-y-2">
              <legend className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-2">
                Why are you reporting this review?
              </legend>
              {REVIEW_REPORT_REASONS.map((value) => (
                <label
                  key={value}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                    reason === value
                      ? "border-primary bg-primary/10 text-neutral-900"
                      : "border-neutral-200 hover:bg-neutral-50 text-neutral-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    value={value}
                    checked={reason === value}
                    onChange={() => setReason(value)}
                    className="accent-neutral-900 w-4 h-4 shrink-0"
                  />
                  <span>{REVIEW_REPORT_REASON_LABELS[value]}</span>
                </label>
              ))}
            </fieldset>

            <div className="space-y-1.5">
              <label htmlFor="report-details" className="text-xs font-semibold text-neutral-700 block">
                Additional details (optional)
              </label>
              <textarea
                id="report-details"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Share any context that helps our team review this…"
                className="w-full rounded-xl border border-neutral-300 px-3 py-2.5 text-sm text-neutral-900 focus:border-primary focus:ring-2 focus:ring-primary/40 outline-none resize-none"
              />
              <p className="text-[11px] text-neutral-500 text-right tabular-nums">
                {details.length} / 500
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-error"
              >
                <AlertCircleIcon size={15} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="btn-base btn-secondary flex-1 text-sm h-11"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-base btn-primary flex-1 text-sm h-11"
              >
                {submitting ? "Submitting…" : "Submit Report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
