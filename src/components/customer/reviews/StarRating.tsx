"use client";

import React, { useId } from "react";

interface StarRatingProps {
  rating: number;
  size?: number;
  showValue?: boolean;
  className?: string;
  label?: string;
}

const STAR_PATH =
  "M12 2.25l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.15l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.25z";

/**
 * Accessible fractional star rating display (supports exact values like 4.3 or 4.8).
 * Uses rich golden fill (#D99100) with crisp stroke contrast against light surfaces.
 */
export function StarRating({
  rating,
  size = 16,
  showValue = false,
  className = "",
  label,
}: StarRatingProps) {
  const uid = useId().replace(/:/g, "");
  const clamped = Math.max(0, Math.min(5, Number.isFinite(rating) ? rating : 0));
  const ariaLabel = label || `${clamped.toFixed(1)} out of 5 stars`;

  return (
    <span
      className={`inline-flex items-center gap-0.5 shrink-0 ${className}`}
      role="img"
      aria-label={ariaLabel}
    >
      {[1, 2, 3, 4, 5].map((starIndex) => {
        const fillRatio = Math.max(0, Math.min(1, clamped - (starIndex - 1)));
        const percent = Math.round(fillRatio * 100);
        const gradId = `dearr-star-${uid}-${starIndex}`;

        return (
          <svg
            key={starIndex}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="shrink-0"
          >
            {percent > 0 && percent < 100 && (
              <defs>
                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset={`${percent}%`} stopColor="#E09A00" />
                  <stop offset={`${percent}%`} stopColor="#E5E4DE" />
                </linearGradient>
              </defs>
            )}
            <path
              d={STAR_PATH}
              fill={
                percent === 100
                  ? "#E09A00"
                  : percent === 0
                  ? "#E5E4DE"
                  : `url(#${gradId})`
              }
              stroke={percent > 0 ? "#B87800" : "#C9C8C0"}
              strokeWidth="0.8"
              strokeLinejoin="round"
            />
          </svg>
        );
      })}
      {showValue && (
        <span className="ml-1 text-xs font-bold text-neutral-900 tabular-nums">
          {clamped.toFixed(1)}
        </span>
      )}
    </span>
  );
}

interface ProductRatingBadgeProps {
  averageRating?: number | null;
  reviewCount?: number | null;
  compact?: boolean;
  className?: string;
}

/**
 * Compact rating pill for product cards: `★ 4.8 (128)`.
 * Hidden completely when there are zero published reviews.
 */
export function ProductRatingBadge({
  averageRating,
  reviewCount,
  compact = false,
  className = "",
}: ProductRatingBadgeProps) {
  const count = Number(reviewCount || 0);
  const avg = Number(averageRating || 0);
  if (count <= 0 || avg <= 0) return null;

  return (
    <span
      className={`inline-flex items-center gap-1 text-neutral-700 ${
        compact ? "text-[11px]" : "text-xs"
      } ${className}`}
      aria-label={`Rated ${avg.toFixed(1)} out of 5 from ${count} review${count === 1 ? "" : "s"}`}
    >
      <svg
        width={compact ? 12 : 13}
        height={compact ? 12 : 13}
        viewBox="0 0 24 24"
        fill="#E09A00"
        stroke="#B87800"
        strokeWidth="0.9"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d={STAR_PATH} />
      </svg>
      <span className="font-bold text-neutral-900 tabular-nums">
        {avg.toFixed(1)}
      </span>
      <span className="text-neutral-500 tabular-nums">
        ({count.toLocaleString("en-IN")})
      </span>
    </span>
  );
}
