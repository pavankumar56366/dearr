"use client";

import React, { useState } from "react";
import { CheckIcon } from "@/components/customer/Icons";
import { formatReviewDate, type PublicReviewItem } from "@/lib/reviews";
import { StarRating } from "./StarRating";
import { ReviewLightbox, type LightboxImageItem } from "./ReviewLightbox";

const AVATAR_TINTS = [
  "bg-[#e8eddf] text-[#30482e]",
  "bg-[#f6efe2] text-[#6b4f1d]",
  "bg-[#edf2f6] text-[#284b63]",
  "bg-[#f3ece9] text-[#5e3a32]",
] as const;

const LONG_REVIEW_THRESHOLD = 260;

interface ReviewCardProps {
  review: PublicReviewItem;
  index?: number;
  highlighted?: boolean;
  onToggleHelpful: (review: PublicReviewItem) => void;
  onReport: (reviewId: string) => void;
}

export function ReviewCard({
  review,
  index = 0,
  highlighted = false,
  onToggleHelpful,
  onReport,
}: ReviewCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const isLong = review.description.length > LONG_REVIEW_THRESHOLD;
  const displayText =
    isLong && !expanded
      ? `${review.description.slice(0, LONG_REVIEW_THRESHOLD).trimEnd()}…`
      : review.description;

  const lightboxImages: LightboxImageItem[] = review.images.map((img) => ({
    id: img.id,
    url: img.url,
    altText: img.altText,
    authorName: review.authorName,
    rating: review.rating,
    reviewId: review.id,
  }));

  return (
    <article
      id={`review-${review.id}`}
      className={`rounded-2xl border bg-surface p-4 sm:p-5 space-y-3 transition-shadow ${
        highlighted
          ? "border-primary ring-2 ring-primary/40 shadow-md"
          : "border-neutral-200/80 shadow-card"
      }`}
    >
      {/* Author Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-extrabold tracking-wide shrink-0 border border-white ring-1 ring-neutral-200/80 ${
              AVATAR_TINTS[index % AVATAR_TINTS.length]
            }`}
            aria-hidden="true"
          >
            {review.authorInitials}
          </div>
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5">
              <span className="text-sm font-bold text-neutral-900 truncate max-w-[180px] sm:max-w-xs">
                {review.authorName}
              </span>
              {review.verifiedPurchase && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-success shrink-0">
                  <CheckIcon size={11} />
                  Verified Purchase
                </span>
              )}
            </div>
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-neutral-500">
              <span>{formatReviewDate(review.createdAt)}</span>
              {review.editedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="italic">Edited</span>
                </>
              )}
              {review.variantLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[180px]">{review.variantLabel}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <StarRating rating={review.rating} size={14} className="mt-1" />
      </div>

      {/* Title & Body */}
      <div className="space-y-1.5">
        {review.title && (
          <h4 className="text-sm font-bold text-neutral-900 leading-snug break-words">
            {review.title}
          </h4>
        )}
        <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line break-words">
          {displayText}
        </p>
        {isLong && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="text-xs font-bold text-neutral-900 underline underline-offset-2 hover:text-neutral-700 cursor-pointer"
          >
            {expanded ? "Show Less" : "Read More"}
          </button>
        )}
      </div>

      {/* Customer Photos */}
      {review.images.length > 0 && (
        <div className="flex items-center flex-wrap gap-2 pt-0.5">
          {review.images.map((img, idx) => (
            <button
              key={img.id}
              type="button"
              onClick={() => setLightboxIdx(idx)}
              aria-label={`Open photo ${idx + 1} from ${review.authorName}`}
              className="group relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100 focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.thumbUrl}
                alt={img.altText}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
            </button>
          ))}
        </div>
      )}

      {/* Official Dearr Reply */}
      {review.reply && (
        <div className="rounded-xl border border-primary/35 bg-primary/8 p-3.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-neutral-900">Official Dearr Reply</span>
            <span className="text-neutral-500">{formatReviewDate(review.reply.updatedAt)}</span>
          </div>
          <p className="text-xs sm:text-sm text-neutral-700 leading-relaxed whitespace-pre-line break-words">
            {review.reply.body}
          </p>
        </div>
      )}

      {/* Footer Actions: Helpful & Report */}
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-neutral-100 text-xs">
        <button
          type="button"
          onClick={() => onToggleHelpful(review)}
          disabled={review.viewerIsOwner}
          aria-pressed={review.viewerHasVotedHelpful}
          title={review.viewerIsOwner ? "You cannot vote on your own review" : undefined}
          className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full border font-semibold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            review.viewerHasVotedHelpful
              ? "border-primary bg-primary/20 text-neutral-900"
              : "border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-50"
          }`}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill={review.viewerHasVotedHelpful ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M7 10v12" />
            <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
          </svg>
          <span>Helpful</span>
          {review.helpfulCount > 0 && (
            <span className="tabular-nums text-[11px] font-bold">
              ({review.helpfulCount})
            </span>
          )}
        </button>

        {!review.viewerIsOwner && (
          <button
            type="button"
            onClick={() => onReport(review.id)}
            className="text-[11px] font-medium text-neutral-500 hover:text-error hover:underline underline-offset-2 py-1 px-2 cursor-pointer"
          >
            Report
          </button>
        )}
      </div>

      {lightboxIdx !== null && (
        <ReviewLightbox
          images={lightboxImages}
          activeIndex={lightboxIdx}
          onChangeIndex={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}
    </article>
  );
}
