"use client";

import React, { useCallback, useEffect, useRef } from "react";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "@/components/customer/Icons";
import { StarRating } from "./StarRating";

export interface LightboxImageItem {
  id: string;
  url: string;
  altText: string;
  authorName?: string;
  rating?: number;
  reviewId?: string;
}

interface ReviewLightboxProps {
  images: LightboxImageItem[];
  activeIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
  onJumpToReview?: (reviewId: string) => void;
}

/**
 * Accessible responsive lightbox supporting swipe gestures, arrow keys,
 * Escape close, focus restoration, and jumping back to the parent review.
 */
export function ReviewLightbox({
  images,
  activeIndex,
  onChangeIndex,
  onClose,
  onJumpToReview,
}: ReviewLightboxProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const count = images.length;
  const safeIndex = Math.max(0, Math.min(activeIndex, count - 1));
  const current = images[safeIndex];

  const handlePrev = useCallback(() => {
    if (count <= 1) return;
    onChangeIndex((safeIndex - 1 + count) % count);
  }, [count, onChangeIndex, safeIndex]);

  const handleNext = useCallback(() => {
    if (count <= 1) return;
    onChangeIndex((safeIndex + 1) % count);
  }, [count, onChangeIndex, safeIndex]);

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    return () => {
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleNext, handlePrev, onClose]);

  if (!current) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Customer photo viewer"
      className="fixed inset-0 z-[80] bg-neutral-950/92 backdrop-blur-xs flex flex-col justify-between p-3 sm:p-6 animate-fade-in"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between gap-3 text-white shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex items-center gap-3 text-xs sm:text-sm">
          <span className="font-bold tabular-nums shrink-0">
            {safeIndex + 1} / {count}
          </span>
          {current.authorName && (
            <span className="truncate text-white/80">by {current.authorName}</span>
          )}
          {typeof current.rating === "number" && current.rating > 0 && (
            <StarRating rating={current.rating} size={13} />
          )}
        </div>

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close photo viewer"
          className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-white cursor-pointer shrink-0"
        >
          <CloseIcon size={20} />
        </button>
      </div>

      {/* Main Image Viewport with Swipe */}
      <div
        className="relative flex-1 min-h-0 flex items-center justify-center my-3 select-none"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = touchStartXRef.current;
          const endX = e.changedTouches[0]?.clientX;
          touchStartXRef.current = null;
          if (startX === null || endX === undefined) return;
          const delta = endX - startX;
          if (Math.abs(delta) > 45) {
            if (delta > 0) handlePrev();
            else handleNext();
          }
        }}
      >
        {count > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous photo"
            className="hidden sm:flex absolute left-0 z-10 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
          >
            <ChevronLeftIcon size={22} />
          </button>
        )}

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={current.url}
          alt={current.altText}
          loading="lazy"
          decoding="async"
          className="max-h-full max-w-full object-contain rounded-xl shadow-2xl"
        />

        {count > 1 && (
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next photo"
            className="hidden sm:flex absolute right-0 z-10 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
          >
            <ChevronRightIcon size={22} />
          </button>
        )}
      </div>

      {/* Bottom Controls */}
      <div
        className="flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 sm:hidden">
          {count > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous photo"
                className="h-10 px-4 rounded-full bg-white/15 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeftIcon size={16} /> Prev
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next photo"
                className="h-10 px-4 rounded-full bg-white/15 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                Next <ChevronRightIcon size={16} />
              </button>
            </>
          )}
        </div>

        <p className="text-xs text-white/70 truncate max-w-md hidden sm:block">
          {current.altText}
        </p>

        {current.reviewId && onJumpToReview && (
          <button
            type="button"
            onClick={() => {
              const targetReviewId = current.reviewId!;
              onClose();
              onJumpToReview(targetReviewId);
            }}
            className="h-10 px-4 rounded-full bg-primary text-neutral-900 text-xs font-bold hover:bg-primary-hover transition-colors cursor-pointer"
          >
            View Review
          </button>
        )}
      </div>
    </div>
  );
}
