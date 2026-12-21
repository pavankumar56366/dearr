"use client";

import React, { useState } from "react";
import { CloseIcon } from "@/components/customer/Icons";
import type { CustomerGalleryPhoto } from "@/lib/reviews";
import { ReviewLightbox, type LightboxImageItem } from "./ReviewLightbox";

interface CustomerPhotoGalleryProps {
  photos: CustomerGalleryPhoto[];
  onJumpToReview?: (reviewId: string) => void;
}

/**
 * Horizontally scrollable square customer photo strip with smooth mobile swipe,
 * "View All Photos" grid dialog, and full lightbox preview.
 * Hidden completely when zero published photos exist.
 */
export function CustomerPhotoGallery({
  photos,
  onJumpToReview,
}: CustomerPhotoGalleryProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [showAllModal, setShowAllModal] = useState(false);

  if (!photos || photos.length === 0) return null;

  const lightboxItems: LightboxImageItem[] = photos.map((p) => ({
    id: p.id,
    url: p.url,
    altText: p.altText,
    authorName: p.authorName,
    rating: p.rating,
    reviewId: p.reviewId,
  }));

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-surface p-4 sm:p-5 space-y-3 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm sm:text-base font-bold text-neutral-900">
          Photos from Customers{" "}
          <span className="text-neutral-500 font-medium text-xs tabular-nums">
            ({photos.length})
          </span>
        </h3>
        {photos.length > 4 && (
          <button
            type="button"
            onClick={() => setShowAllModal(true)}
            className="text-xs font-bold text-neutral-800 hover:underline underline-offset-2 cursor-pointer shrink-0"
          >
            View All Photos
          </button>
        )}
      </div>

      {/* Horizontally scrollable square strip */}
      <div
        className="flex items-center gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory scrollbar-hide"
        role="region"
        aria-label="Customer uploaded product photos"
      >
        {photos.slice(0, 12).map((photo, idx) => (
          <button
            key={photo.id}
            type="button"
            onClick={() => setLightboxIndex(idx)}
            aria-label={`View customer photo ${idx + 1} by ${photo.authorName}`}
            className="group relative w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100 shrink-0 snap-start focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.thumbUrl}
              alt={photo.altText}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
          </button>
        ))}

        {photos.length > 12 && (
          <button
            type="button"
            onClick={() => setShowAllModal(true)}
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl border border-dashed border-neutral-300 bg-canvas text-neutral-800 text-xs font-bold shrink-0 snap-start flex flex-col items-center justify-center hover:border-primary hover:bg-primary/10 transition-colors cursor-pointer"
          >
            <span>+{photos.length - 12}</span>
            <span className="text-[10px] font-medium text-neutral-500">More</span>
          </button>
        )}
      </div>

      {/* All Photos Grid Modal */}
      {showAllModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="All customer photos"
          className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center bg-neutral-900/55 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
          onClick={() => setShowAllModal(false)}
        >
          <div
            className="w-full sm:max-w-3xl bg-surface rounded-t-3xl sm:rounded-2xl border border-neutral-200 shadow-modal max-h-[88dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 shrink-0">
              <h3 className="text-base font-bold text-neutral-900">
                All Customer Photos ({photos.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowAllModal(false)}
                aria-label="Close photos gallery"
                className="w-9 h-9 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 cursor-pointer"
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
              {photos.map((photo, idx) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => {
                    setShowAllModal(false);
                    setLightboxIndex(idx);
                  }}
                  aria-label={`Open photo ${idx + 1} by ${photo.authorName}`}
                  className="relative aspect-square rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100 focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.thumbUrl}
                    alt={photo.altText}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightboxIndex !== null && (
        <ReviewLightbox
          images={lightboxItems}
          activeIndex={lightboxIndex}
          onChangeIndex={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onJumpToReview={onJumpToReview}
        />
      )}
    </div>
  );
}
