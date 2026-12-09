"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PackageIcon,
  AlertCircleIcon,
  SparkleIcon,
} from "@/components/customer/Icons";
import type { HomepageShowcaseItem } from "@/lib/admin-reviews";
import { isUploadPath } from "@/lib/product-image";

interface OurClientsSaySectionProps {
  reviews: HomepageShowcaseItem[];
  isLoading?: boolean;
  hasError?: boolean;
  onRetry?: () => void;
  showEmptyState?: boolean;
  previewViewport?: "responsive" | "desktop" | "tablet" | "mobile";
}

const FLOAT_CADENCE = [
  { duration: "5.2s", delay: "-0.2s" },
  { duration: "6.1s", delay: "-1.6s" },
  { duration: "5.6s", delay: "-2.9s" },
  { duration: "6.4s", delay: "-0.9s" },
] as const;

const AVATAR_TINTS = [
  "bg-[#e8eddf] text-[#30482e]",
  "bg-[#f6efe2] text-[#6b4f1d]",
  "bg-[#edf2f6] text-[#284b63]",
  "bg-[#f3ece9] text-[#5e3a32]",
] as const;

function getCustomerInitials(name: string): string {
  const parts = (name || "Customer").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function ReviewStarRow({ rating }: { rating: number }) {
  const clamped = Math.min(5, Math.max(1, Math.round(rating || 5)));
  return (
    <div className="flex items-center gap-1" aria-label={`${clamped} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill={star <= clamped ? "#F5B400" : "#E5E5E0"}
          aria-hidden="true"
          className="shrink-0"
        >
          <path d="M12 2.25l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.15l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.25z" />
        </svg>
      ))}
    </div>
  );
}

function CustomerAvatarBadge({
  name,
  avatarUrl,
  tintIndex,
}: {
  name: string;
  avatarUrl: string | null;
  tintIndex: number;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (avatarUrl && !imgFailed) {
    return (
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border-2 border-white bg-neutral-100 shadow-xs ring-1 ring-neutral-200/80">
        <Image
          src={avatarUrl}
          alt={name}
          fill
          unoptimized={isUploadPath(avatarUrl)}
          sizes="48px"
          className="object-cover"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-white text-xs font-extrabold tracking-wide shadow-xs ring-1 ring-neutral-200/80 ${
        AVATAR_TINTS[tintIndex % AVATAR_TINTS.length]
      }`}
      aria-hidden="true"
    >
      {getCustomerInitials(name)}
    </div>
  );
}

function MarketingMediaAvatar({
  mediaUrl,
  title,
}: {
  mediaUrl: string | null;
  title: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (mediaUrl && !imgFailed) {
    return (
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border-2 border-white bg-[#f4f7f2] shadow-xs ring-1 ring-[#dce6d5]">
        <Image
          src={mediaUrl}
          alt={title}
          fill
          unoptimized={isUploadPath(mediaUrl)}
          sizes="48px"
          className="object-cover"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-white bg-[#e8eddf] text-[#30482e] shadow-xs ring-1 ring-[#dce6d5]"
      aria-hidden="true"
    >
      <SparkleIcon size={20} />
    </div>
  );
}

function ReviewProductAssociation({ review }: { review: HomepageShowcaseItem }) {
  const [prodImgFailed, setProdImgFailed] = useState(false);
  const canNavigate = Boolean(review.productAvailable && review.productSlug);
  const showProductPhoto = Boolean(review.productImage && !prodImgFailed);

  const thumbnail = (
    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-neutral-200/75 bg-neutral-100 text-neutral-400">
      {showProductPhoto ? (
        <Image
          src={review.productImage!}
          alt={review.productName}
          fill
          unoptimized={isUploadPath(review.productImage!)}
          sizes="40px"
          className="object-cover transition-transform duration-300 group-hover/prodlink:scale-105"
          onError={() => setProdImgFailed(true)}
        />
      ) : (
        <PackageIcon size={16} />
      )}
    </div>
  );

  if (canNavigate) {
    return (
      <Link
        href={`/product/${encodeURIComponent(review.productSlug!)}`}
        className="group/prodlink mt-4 flex items-center gap-2.5 rounded-xl border-t border-neutral-100 pt-3 transition-colors hover:text-[#2A7C13] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {thumbnail}
        <div className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold text-neutral-900 transition-colors group-hover/prodlink:text-[#2A7C13]">
            {review.productName}
          </span>
          <span className="block text-[10px] font-medium text-neutral-500">
            View product →
          </span>
        </div>
      </Link>
    );
  }

  return (
    <div
      className="mt-4 flex items-center gap-2.5 border-t border-neutral-100 pt-3 opacity-75"
      aria-disabled="true"
    >
      {thumbnail}
      <div className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium text-neutral-600">
          {review.productName || "Product unavailable"}
        </span>
        <span className="block text-[10px] text-neutral-400">
          Currently unavailable
        </span>
      </div>
    </div>
  );
}

/**
 * Shared animated card used on both homepage showcase and admin live previews.
 * Renders customer reviews or clearly labeled promotional highlights without fake ratings.
 */
export function ShowcaseCard({
  item,
  index = 0,
  disableFloat = false,
}: {
  item: HomepageShowcaseItem;
  index?: number;
  disableFloat?: boolean;
}) {
  const cadence = FLOAT_CADENCE[index % FLOAT_CADENCE.length];
  const isMarketing = item.kind === "marketing";
  const cleanTitle = item.title.trim();

  return (
    <article
      className={`${disableFloat ? "" : "dearr-client-float "}flex h-full flex-col`}
      style={
        disableFloat
          ? undefined
          : {
              animationDuration: cadence.duration,
              animationDelay: cadence.delay,
            }
      }
    >
      {/* Top Identity Row Above Speech Bubble */}
      <div className="flex items-center gap-3 px-1">
        {isMarketing ? (
          <>
            <MarketingMediaAvatar mediaUrl={item.mediaUrl} title={item.title} />
            <div className="min-w-0">
              <h3 className="truncate text-[13px] font-bold uppercase tracking-[0.06em] text-neutral-900">
                Dearr Studio
              </h3>
              <span className="mt-0.5 inline-flex items-center rounded-full border border-[#dce6d5] bg-[#f4f7f2] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#30482e]">
                {item.badgeLabel}
              </span>
            </div>
          </>
        ) : (
          <>
            <CustomerAvatarBadge
              name={item.customerName}
              avatarUrl={item.customerAvatarUrl}
              tintIndex={index}
            />
            <div className="min-w-0">
              <h3 className="truncate text-[13px] font-bold uppercase tracking-[0.06em] text-neutral-900">
                {item.customerName}
              </h3>
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                {item.verifiedPurchase ? "Verified Buyer" : "Customer"}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Speech-Bubble Card Body */}
      <div className="relative mt-3.5 flex flex-1 flex-col justify-between rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-[0_10px_28px_-10px_rgba(32,33,36,0.08)] transition-shadow duration-300 hover:border-neutral-300/90 hover:shadow-[0_14px_34px_-10px_rgba(32,33,36,0.14)]">
        {/* Upward Speech Bubble Pointer Notch */}
        <span
          aria-hidden="true"
          className="absolute -top-2 left-5 h-3.5 w-3.5 rotate-45 border-l border-t border-neutral-200/80 bg-white"
        />

        {isMarketing ? (
          <div>
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f4f7f2] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#30482e]">
                {item.badgeLabel}
              </span>
            </div>
            <p className="mb-1.5 line-clamp-2 text-[13px] font-bold leading-snug text-neutral-900">
              {cleanTitle}
            </p>
            <p className="line-clamp-4 min-h-[4.2rem] text-[13px] leading-relaxed text-neutral-700">
              {item.content.trim()}
            </p>
          </div>
        ) : (
          <div>
            <span
              aria-hidden="true"
              className="mb-2 block font-serif text-3xl font-black leading-none text-neutral-900 select-none"
            >
              &ldquo;
            </span>
            {cleanTitle.length > 0 &&
              !item.comment
                .trim()
                .toLowerCase()
                .startsWith(cleanTitle.toLowerCase().slice(0, 12)) && (
                <p className="mb-1 line-clamp-1 text-xs font-bold text-neutral-900">
                  {cleanTitle}
                </p>
              )}
            <p className="line-clamp-4 min-h-[4.8rem] text-[13px] leading-relaxed text-neutral-700">
              {item.comment.trim()}
            </p>
          </div>
        )}

        <div>
          {!isMarketing && (
            <div className="mt-3.5">
              <ReviewStarRow rating={item.rating} />
            </div>
          )}
          <ReviewProductAssociation review={item} />
        </div>
      </div>
    </article>
  );
}

/**
 * OurClientsSaySection — Interactive staggered client testimonial & highlight showcase
 * backed strictly by admin-curated customer reviews and promotional product cards.
 */
export default function OurClientsSaySection({
  reviews,
  isLoading = false,
  hasError = false,
  onRetry,
  showEmptyState = false,
  previewViewport = "responsive",
}: OurClientsSaySectionProps) {
  const [perView, setPerView] = useState<number>(
    previewViewport === "mobile"
      ? 1
      : previewViewport === "tablet"
      ? 2
      : previewViewport === "desktop"
      ? 4
      : 4
  );
  const [activeOffset, setActiveOffset] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const swipeStartX = useRef<number | null>(null);
  const swipeStartY = useRef<number | null>(null);
  const swipeAxisLocked = useRef<"x" | "y" | null>(null);
  const latestDragX = useRef<number>(0);

  // Sync visible card count with viewport or preview switcher
  useEffect(() => {
    if (previewViewport === "mobile") {
      setPerView(1);
      return;
    }
    if (previewViewport === "tablet") {
      setPerView(2);
      return;
    }
    if (previewViewport === "desktop") {
      setPerView(4);
      return;
    }

    const updatePerView = () => {
      if (window.innerWidth >= 1024) setPerView(4);
      else if (window.innerWidth >= 768) setPerView(2);
      else setPerView(1);
    };

    updatePerView();
    window.addEventListener("resize", updatePerView);
    return () => window.removeEventListener("resize", updatePerView);
  }, [previewViewport]);

  const maxOffset = Math.max(0, reviews.length - perView);

  // Clamp active offset whenever reviews length or responsive breakpoint changes
  useEffect(() => {
    setActiveOffset((prev) => Math.min(prev, maxOffset));
  }, [maxOffset]);

  // Distinct page snap points (full pages without blank trailing column)
  const snapStops = useMemo(() => {
    if (reviews.length === 0 || maxOffset === 0) return [0];
    const stops: number[] = [];
    for (let i = 0; i < maxOffset; i += perView) {
      stops.push(i);
    }
    if (stops[stops.length - 1] !== maxOffset) {
      stops.push(maxOffset);
    }
    return stops;
  }, [reviews.length, maxOffset, perView]);

  const currentSnapIndex = useMemo(() => {
    let closestIdx = 0;
    let minDiff = Infinity;
    snapStops.forEach((stop, idx) => {
      const diff = Math.abs(stop - activeOffset);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = idx;
      }
    });
    return closestIdx;
  }, [snapStops, activeOffset]);

  const handleNext = useCallback(() => {
    if (maxOffset <= 0) return;
    setActiveOffset((prev) => {
      const nextIdx = snapStops.findIndex((s) => s > prev);
      return nextIdx !== -1 ? snapStops[nextIdx] : 0;
    });
  }, [maxOffset, snapStops]);

  const handlePrev = useCallback(() => {
    if (maxOffset <= 0) return;
    setActiveOffset((prev) => {
      const earlier = snapStops.filter((s) => s < prev);
      return earlier.length > 0 ? earlier[earlier.length - 1] : maxOffset;
    });
  }, [maxOffset, snapStops]);

  const resetSwipe = useCallback(() => {
    swipeStartX.current = null;
    swipeStartY.current = null;
    swipeAxisLocked.current = null;
    latestDragX.current = 0;
    setIsDragging(false);
    setDragOffsetPx(0);
  }, []);

  const shouldIgnoreGestureStart = (target: EventTarget | null) => {
    return target instanceof HTMLElement && Boolean(target.closest("a, button"));
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (maxOffset <= 0 || e.targetTouches.length !== 1) return;
    if (shouldIgnoreGestureStart(e.target)) return;
    swipeStartX.current = e.targetTouches[0].clientX;
    swipeStartY.current = e.targetTouches[0].clientY;
    swipeAxisLocked.current = null;
    latestDragX.current = 0;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (swipeStartX.current === null || swipeStartY.current === null) return;
    const touch = e.targetTouches[0] || e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - swipeStartX.current;
    const dy = touch.clientY - swipeStartY.current;

    if (!swipeAxisLocked.current) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      swipeAxisLocked.current = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
    }

    if (swipeAxisLocked.current === "x") {
      latestDragX.current = dx;
      setDragOffsetPx(dx);
    }
  };

  const handleTouchEnd = () => {
    if (swipeStartX.current === null) return;
    const finalDx = latestDragX.current;
    if (swipeAxisLocked.current === "x" && Math.abs(finalDx) > 35) {
      if (finalDx < 0) handleNext();
      else handlePrev();
    }
    resetSwipe();
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (maxOffset <= 0 || e.pointerType !== "mouse" || e.button !== 0) return;
    if (shouldIgnoreGestureStart(e.target)) return;
    swipeStartX.current = e.clientX;
    swipeStartY.current = e.clientY;
    swipeAxisLocked.current = "x";
    latestDragX.current = 0;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || e.pointerType !== "mouse" || swipeStartX.current === null) return;
    const dx = e.clientX - swipeStartX.current;
    latestDragX.current = dx;
    setDragOffsetPx(dx);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (swipeStartX.current === null || e.pointerType !== "mouse") return;
    const finalDx = latestDragX.current;
    if (Math.abs(finalDx) > 40) {
      if (finalDx < 0) handleNext();
      else handlePrev();
    }
    resetSwipe();
  };

  const handlePointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    resetSwipe();
  };

  // Hide completely on public storefront when admin has not enabled any homepage reviews
  if (!isLoading && !hasError && reviews.length === 0 && !showEmptyState) {
    return null;
  }

  const cardWidthClass =
    previewViewport === "mobile"
      ? "w-full"
      : previewViewport === "tablet"
      ? "w-1/2"
      : previewViewport === "desktop"
      ? "w-1/4"
      : "w-full md:w-1/2 lg:w-1/4";

  const staggerOffsetClass =
    previewViewport === "mobile"
      ? ""
      : previewViewport === "tablet" || previewViewport === "desktop"
      ? "mt-7"
      : "md:mt-7 lg:mt-8";

  const centerSinglePage = reviews.length < perView && activeOffset === 0;

  return (
    <section
      id="our-clients-say"
      aria-labelledby="our-clients-say-heading"
      className="mx-auto max-w-6xl px-3 py-10 sm:px-6 sm:py-14 overflow-x-clip"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          handlePrev();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          handleNext();
        }
      }}
    >
      {/* Centered Heading Block matching reference composition */}
      <div className="mb-8 text-center sm:mb-10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-neutral-500">
          Verified Reviews &amp; Product Highlights
        </p>
        <h2
          id="our-clients-say-heading"
          className="mt-2 text-2xl font-extrabold uppercase tracking-[0.06em] text-neutral-900 sm:text-3xl"
        >
          OUR CLIENTS SAY
        </h2>
        <div
          aria-hidden="true"
          className="mx-auto mt-3 h-[3px] w-12 rounded-full bg-neutral-900"
        />
      </div>

      {/* Loading Skeleton State */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className={`animate-pulse ${slot % 2 === 1 ? "md:mt-7 lg:mt-8" : ""}`}
            >
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-full bg-neutral-200" />
                <div className="space-y-1.5">
                  <div className="h-3 w-24 rounded bg-neutral-200" />
                  <div className="h-2.5 w-16 rounded bg-neutral-100" />
                </div>
              </div>
              <div className="mt-3.5 h-48 rounded-2xl border border-neutral-200 bg-white p-5">
                <div className="h-5 w-5 rounded bg-neutral-200" />
                <div className="mt-3 space-y-2">
                  <div className="h-3 w-full rounded bg-neutral-100" />
                  <div className="h-3 w-11/12 rounded bg-neutral-100" />
                  <div className="h-3 w-3/4 rounded bg-neutral-100" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : hasError ? (
        /* Error State */
        <div
          role="status"
          className="mx-auto max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-xs"
        >
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <AlertCircleIcon size={20} />
          </div>
          <p className="mt-3 text-sm font-semibold text-neutral-900">
            Could not load customer reviews right now
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Please refresh the page to view featured customer feedback.
          </p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 rounded-xl bg-neutral-900 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-neutral-800 cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      ) : reviews.length === 0 ? (
        /* Empty State (rendered in Admin Preview when nothing selected) */
        <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-neutral-300 bg-white p-8 text-center">
          <p className="text-sm font-bold text-neutral-900">
            No homepage reviews selected yet
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Enable and select approved customer reviews in the Admin Reviews panel to display them in this section.
          </p>
        </div>
      ) : (
        /* Interactive Staggered Floating Reviews Carousel */
        <div className="relative">
          <div
            className="overflow-hidden pt-6 pb-10 -mt-3 -mb-5 touch-pan-y select-none"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={resetSwipe}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerLeave}
            onPointerLeave={handlePointerLeave}
          >
            <div
              className={`flex items-start will-change-transform ${centerSinglePage ? "justify-center" : ""}`}
              style={{
                transform: `translate3d(calc(-${(activeOffset * 100) / perView}% + ${dragOffsetPx}px), 0, 0)`,
                transition: isDragging
                  ? "none"
                  : "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {reviews.map((review, idx) => {
                const isStaggered = idx % 2 === 1;

                return (
                  <div
                    key={`${review.kind}-${review.id}`}
                    className={`${cardWidthClass} shrink-0 px-2.5 sm:px-3 ${
                      isStaggered ? staggerOffsetClass : ""
                    }`}
                  >
                    <ShowcaseCard item={review} index={idx} />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Navigation Controls & Pagination Indicators when more cards exist than visible slots */}
          {maxOffset > 0 && (
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous client reviews"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-700 shadow-2xs transition-colors hover:border-neutral-300 hover:bg-neutral-50 hover:text-neutral-900 cursor-pointer"
              >
                <ChevronLeftIcon size={16} />
              </button>

              <div className="flex items-center gap-1.5" role="tablist" aria-label="Review pages">
                {snapStops.map((stop, idx) => {
                  const isActive = idx === currentSnapIndex;
                  return (
                    <button
                      key={stop}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Show review slide ${idx + 1} of ${snapStops.length}`}
                      onClick={() => setActiveOffset(stop)}
                      className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                        isActive
                          ? "w-6 bg-neutral-900"
                          : "w-2 bg-neutral-300 hover:bg-neutral-400"
                      }`}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleNext}
                aria-label="Next client reviews"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-700 shadow-2xs transition-colors hover:border-neutral-300 hover:bg-neutral-50 hover:text-neutral-900 cursor-pointer"
              >
                <ChevronRightIcon size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
