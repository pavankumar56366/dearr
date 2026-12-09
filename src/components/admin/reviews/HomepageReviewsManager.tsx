"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type {
  AdminMarketingReview,
  AdminReview,
  HomepageMarketingItem,
  HomepageReviewItem,
  HomepageShowcaseItem,
  MarketingReviewStatus,
  ReviewStatus,
} from "@/lib/admin-reviews";
import { isUploadPath } from "@/lib/product-image";
import { OurClientsSaySection } from "@/components/customer/home";
import {
  CheckCircleIcon,
  EyeIcon,
  PackageIcon,
  StarIcon,
  XIcon,
  ExternalLinkIcon,
  AlertCircleIcon,
} from "../AdminIcons";

export type SelectedShowcaseEntry =
  | { key: string; kind: "customer"; review: AdminReview }
  | { key: string; kind: "marketing"; marketing: AdminMarketingReview };

interface HomepageReviewsManagerProps {
  reviews: AdminReview[];
  marketingReviews: AdminMarketingReview[];
  draftSelectedKeys: string[];
  draftCustomerStatuses: Record<string, ReviewStatus>;
  draftMarketingStatuses: Record<string, MarketingReviewStatus>;
  hasUnsavedChanges: boolean;
  isPublishing: boolean;
  publishError: string | null;
  onMoveItem: (key: string, direction: -1 | 1) => void;
  onDeselectItem: (key: string) => void;
  onToggleEnable: (kind: "customer" | "marketing", id: string) => void;
  onUploadAvatar: (reviewId: string, file: File) => Promise<void>;
  onRemoveAvatar: (reviewId: string) => Promise<void>;
  onEditMarketing?: (item: AdminMarketingReview) => void;
  onDiscardDraft: () => void;
  onPublishDraft: () => Promise<void>;
}

function getInitials(name: string): string {
  const parts = (name || "Customer").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function toCustomerPreviewItem(review: AdminReview, index: number): HomepageReviewItem {
  return {
    kind: "customer",
    id: review.id,
    productId: review.productId,
    productSlug: review.productAvailable ? review.productSlug : null,
    productName: review.productName || "Product unavailable",
    productImage: review.productExists ? review.productImage || null : null,
    productAvailable: Boolean(review.productAvailable),
    customerName: review.customerName || "Verified Buyer",
    customerAvatarUrl: review.customerAvatarUrl || null,
    rating: review.rating,
    title: review.title,
    comment: review.comment,
    verifiedPurchase: review.verifiedPurchase,
    homepageSortOrder: index,
  };
}

function toMarketingPreviewItem(
  item: AdminMarketingReview,
  index: number
): HomepageMarketingItem {
  return {
    kind: "marketing",
    id: item.id,
    productId: item.productId,
    productSlug: item.productAvailable ? item.productSlug : null,
    productName: item.productName || "Product unavailable",
    productImage: item.productExists ? item.productImage || null : null,
    productAvailable: Boolean(item.productAvailable),
    title: item.title,
    content: item.content,
    badgeLabel: item.badgeLabel,
    mediaUrl: item.mediaUrl,
    homepageSortOrder: index,
  };
}

/**
 * Unified admin curator for selecting, enabling/disabling, reordering, and previewing
 * both genuine customer reviews and promotional marketing cards on "Our Clients Say".
 */
export function HomepageReviewsManager({
  reviews,
  marketingReviews,
  draftSelectedKeys,
  draftCustomerStatuses,
  draftMarketingStatuses,
  hasUnsavedChanges,
  isPublishing,
  publishError,
  onMoveItem,
  onDeselectItem,
  onToggleEnable,
  onUploadAvatar,
  onRemoveAvatar,
  onEditMarketing,
  onDiscardDraft,
  onPublishDraft,
}: HomepageReviewsManagerProps) {
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [uploadingAvatarId, setUploadingAvatarId] = useState<string | null>(null);

  const reviewByKey = useMemo(() => {
    const map = new Map<string, SelectedShowcaseEntry>();
    for (const r of reviews) {
      map.set(`customer:${r.id}`, { key: `customer:${r.id}`, kind: "customer", review: r });
    }
    for (const m of marketingReviews) {
      map.set(`marketing:${m.id}`, { key: `marketing:${m.id}`, kind: "marketing", marketing: m });
    }
    return map;
  }, [reviews, marketingReviews]);

  const selectedEntries = useMemo(() => {
    return draftSelectedKeys
      .map((key) => reviewByKey.get(key))
      .filter((entry): entry is SelectedShowcaseEntry => Boolean(entry));
  }, [draftSelectedKeys, reviewByKey]);

  const isEntryEnabled = (entry: SelectedShowcaseEntry): boolean => {
    if (entry.kind === "customer") {
      return (draftCustomerStatuses[entry.review.id] ?? entry.review.status) === "approved";
    }
    return (draftMarketingStatuses[entry.marketing.id] ?? entry.marketing.status) === "published";
  };

  const previewItems: HomepageShowcaseItem[] = useMemo(() => {
    return selectedEntries
      .filter((entry) => isEntryEnabled(entry))
      .map((entry, idx) =>
        entry.kind === "customer"
          ? toCustomerPreviewItem(entry.review, idx)
          : toMarketingPreviewItem(entry.marketing, idx)
      );
  }, [selectedEntries, draftCustomerStatuses, draftMarketingStatuses]);

  const disabledSelectedCount = selectedEntries.filter((e) => !isEntryEnabled(e)).length;
  const unavailableProductCount = selectedEntries.filter((e) =>
    e.kind === "customer" ? !e.review.productAvailable : !e.marketing.productAvailable
  ).length;

  const handleAvatarFileChange = async (reviewId: string, file?: File | null) => {
    if (!file) return;
    try {
      setUploadingAvatarId(reviewId);
      await onUploadAvatar(reviewId, file);
    } finally {
      setUploadingAvatarId(null);
    }
  };

  return (
    <>
      <section
        aria-label="Homepage Showcase Manager"
        className="p-5 rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-neutral-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-base sm:text-lg font-bold text-neutral-900">
                Homepage Showcase (&ldquo;Our Clients Say&rdquo;)
              </h2>
              {hasUnsavedChanges ? (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  Unsaved Draft Changes
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <CheckCircleIcon size={12} className="text-emerald-600" />
                  Synced Live
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-500">
              Mix genuine customer reviews and promotional marketing highlights, enable or disable visibility, reorder cards, and preview before publishing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPreviewModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-bold text-neutral-800 transition-colors cursor-pointer"
            >
              <EyeIcon size={14} />
              <span>Preview Before Publishing ({previewItems.length})</span>
            </button>

            {hasUnsavedChanges && (
              <button
                type="button"
                disabled={isPublishing}
                onClick={onDiscardDraft}
                className="px-3 py-2 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 disabled:opacity-50 cursor-pointer"
              >
                Discard
              </button>
            )}

            <button
              type="button"
              disabled={!hasUnsavedChanges || isPublishing}
              onClick={onPublishDraft}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-[#91BC7A] text-neutral-900 text-xs font-bold shadow-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <CheckCircleIcon size={14} />
              <span>{isPublishing ? "Publishing..." : "Publish Homepage Changes"}</span>
            </button>

            <Link
              href="/#our-clients-say"
              target="_blank"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              <span>View Live</span>
              <ExternalLinkIcon size={12} />
            </Link>
          </div>
        </div>

        {publishError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
            <AlertCircleIcon size={16} className="shrink-0 text-rose-600" />
            <span>{publishError}</span>
          </div>
        )}

        {(disabledSelectedCount > 0 || unavailableProductCount > 0) && (
          <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-200 text-xs text-amber-950 space-y-1">
            {disabledSelectedCount > 0 && (
              <p>
                <strong>{disabledSelectedCount}</strong> selected card(s) are currently disabled or draft and stay hidden until enabled/published.
              </p>
            )}
            {unavailableProductCount > 0 && (
              <p>
                <strong>{unavailableProductCount}</strong> selected card(s) reference an inactive or removed product and render safely without broken links.
              </p>
            )}
          </div>
        )}

        {selectedEntries.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 text-center space-y-1">
            <p className="text-xs font-bold text-neutral-800">
              No homepage cards selected yet
            </p>
            <p className="text-[11px] text-neutral-500">
              Select customer reviews or marketing highlights below to feature and order them in &ldquo;Our Clients Say&rdquo;.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {selectedEntries.map((entry, index) => {
              const enabled = isEntryEnabled(entry);

              if (entry.kind === "marketing") {
                const m = entry.marketing;
                return (
                  <div
                    key={entry.key}
                    className={`flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                      enabled
                        ? "bg-[#fafcf8] border-[#dce6d5]"
                        : "bg-neutral-50 border-neutral-200/70 opacity-80"
                    }`}
                  >
                    <div className="flex items-start md:items-center gap-3 min-w-0 flex-1">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#30482e] text-[11px] font-bold text-white font-mono">
                        #{index + 1}
                      </span>

                      <div className="relative h-10 w-10 rounded-full overflow-hidden border border-[#dce6d5] bg-[#e8eddf] flex items-center justify-center text-[10px] font-extrabold text-[#30482e] shrink-0">
                        {m.mediaUrl ? (
                          <Image
                            src={m.mediaUrl}
                            alt={m.title}
                            fill
                            unoptimized={isUploadPath(m.mediaUrl)}
                            sizes="40px"
                            className="object-cover"
                          />
                        ) : (
                          <span>AD</span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#f4f7f2] text-[#30482e] border border-[#dce6d5]">
                            Marketing · {m.badgeLabel}
                          </span>
                          <span className="text-xs font-bold text-neutral-900 truncate">
                            {m.title}
                          </span>
                          {!enabled && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              {(draftMarketingStatuses[m.id] ?? m.status) === "draft" ? "Draft" : "Disabled"}
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] text-neutral-600 line-clamp-1">{m.content}</p>

                        <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                          <div className="relative h-4 w-4 rounded overflow-hidden bg-neutral-100 shrink-0 flex items-center justify-center">
                            {m.productExists && m.productImage ? (
                              <Image
                                src={m.productImage}
                                alt={m.productName}
                                fill
                                unoptimized={isUploadPath(m.productImage)}
                                sizes="16px"
                                className="object-cover"
                              />
                            ) : (
                              <PackageIcon size={10} />
                            )}
                          </div>
                          <span className="truncate font-medium text-neutral-700">{m.productName}</span>
                          {!m.productAvailable && (
                            <span className="text-[10px] text-amber-700 font-semibold">
                              (Product unavailable)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 self-end md:self-center shrink-0">
                      {onEditMarketing && (
                        <button
                          type="button"
                          onClick={() => onEditMarketing(m)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleEnable("marketing", m.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          enabled
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                            : "bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-100"
                        }`}
                      >
                        {enabled ? "Published" : "Publish"}
                      </button>

                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => onMoveItem(entry.key, -1)}
                        aria-label={`Move ${m.title} up`}
                        className="px-2 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-bold text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        ↑
                      </button>

                      <button
                        type="button"
                        disabled={index === selectedEntries.length - 1}
                        onClick={() => onMoveItem(entry.key, 1)}
                        aria-label={`Move ${m.title} down`}
                        className="px-2 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-bold text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        ↓
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeselectItem(entry.key)}
                        aria-label={`Remove ${m.title} from homepage`}
                        className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 cursor-pointer"
                      >
                        <XIcon size={14} />
                      </button>
                    </div>
                  </div>
                );
              }

              const review = entry.review;
              return (
                <div
                  key={entry.key}
                  className={`flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                    enabled
                      ? "bg-white border-neutral-200/90"
                      : "bg-neutral-50 border-neutral-200/70 opacity-80"
                  }`}
                >
                  <div className="flex items-start md:items-center gap-3 min-w-0 flex-1">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-neutral-900 text-[11px] font-bold text-white font-mono">
                      #{index + 1}
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="relative h-10 w-10 rounded-full overflow-hidden border border-neutral-200 bg-neutral-100 flex items-center justify-center text-xs font-bold text-neutral-700">
                        {review.customerAvatarUrl ? (
                          <Image
                            src={review.customerAvatarUrl}
                            alt={review.customerName}
                            fill
                            unoptimized={isUploadPath(review.customerAvatarUrl)}
                            sizes="40px"
                            className="object-cover"
                          />
                        ) : (
                          <span>{getInitials(review.customerName)}</span>
                        )}
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <label className="text-[10px] font-bold text-primary-dark hover:underline cursor-pointer">
                          {uploadingAvatarId === review.id ? "Uploading..." : "Photo"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={uploadingAvatarId === review.id}
                            className="sr-only"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              void handleAvatarFileChange(review.id, f);
                            }}
                          />
                        </label>
                        {review.customerAvatarUrl && (
                          <button
                            type="button"
                            onClick={() => void onRemoveAvatar(review.id)}
                            className="text-left text-[10px] font-semibold text-neutral-400 hover:text-rose-600 cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-100 text-neutral-700 border border-neutral-200">
                          Customer
                        </span>
                        <span className="text-xs font-bold text-neutral-900 truncate">
                          {review.customerName}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-600">
                          <StarIcon size={12} className="fill-amber-400 text-amber-400" />
                          {review.rating}.0
                        </span>
                        {!enabled && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            Disabled
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-neutral-600 line-clamp-1">
                        &ldquo;{review.comment}&rdquo;
                      </p>

                      <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                        <div className="relative h-4 w-4 rounded overflow-hidden bg-neutral-100 shrink-0 flex items-center justify-center">
                          {review.productExists && review.productImage ? (
                            <Image
                              src={review.productImage}
                              alt={review.productName}
                              fill
                              unoptimized={isUploadPath(review.productImage)}
                              sizes="16px"
                              className="object-cover"
                            />
                          ) : (
                            <PackageIcon size={10} />
                          )}
                        </div>
                        <span className="truncate font-medium text-neutral-700">
                          {review.productName}
                        </span>
                        {!review.productAvailable && (
                          <span className="text-[10px] text-amber-700 font-semibold">
                            (Product unavailable)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-end md:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleEnable("customer", review.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        enabled
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                          : "bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-100"
                      }`}
                    >
                      {enabled ? "Enabled" : "Enable"}
                    </button>

                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => onMoveItem(entry.key, -1)}
                      aria-label={`Move ${review.customerName}'s review up`}
                      className="px-2 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-bold text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      ↑
                    </button>

                    <button
                      type="button"
                      disabled={index === selectedEntries.length - 1}
                      onClick={() => onMoveItem(entry.key, 1)}
                      aria-label={`Move ${review.customerName}'s review down`}
                      className="px-2 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-bold text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      ↓
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeselectItem(entry.key)}
                      aria-label={`Remove ${review.customerName}'s review from homepage`}
                      className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 cursor-pointer"
                    >
                      <XIcon size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {showPreviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="homepage-preview-modal-title"
        >
          <div className="bg-canvas rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-surface border-b border-neutral-200">
              <div>
                <h3
                  id="homepage-preview-modal-title"
                  className="font-display text-base font-bold text-neutral-900"
                >
                  Homepage &ldquo;Our Clients Say&rdquo; Preview
                </h3>
                <p className="text-xs text-neutral-500">
                  Previewing {previewItems.length} active card(s) across Customer Reviews &amp; Marketing Highlights
                  {hasUnsavedChanges ? " (unsaved draft)" : " (live state)"}.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-100 p-0.5 text-xs font-semibold">
                  {(["desktop", "tablet", "mobile"] as const).map((vp) => (
                    <button
                      key={vp}
                      type="button"
                      onClick={() => setPreviewViewport(vp)}
                      className={`px-2.5 py-1 rounded-lg capitalize transition-colors cursor-pointer ${
                        previewViewport === vp
                          ? "bg-white text-neutral-900 shadow-2xs"
                          : "text-neutral-500 hover:text-neutral-800"
                      }`}
                    >
                      {vp}
                    </button>
                  ))}
                </div>

                {hasUnsavedChanges && (
                  <button
                    type="button"
                    disabled={isPublishing}
                    onClick={async () => {
                      await onPublishDraft();
                      setShowPreviewModal(false);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-[#91BC7A] text-neutral-900 text-xs font-bold cursor-pointer"
                  >
                    {isPublishing ? "Publishing..." : "Publish Now"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowPreviewModal(false)}
                  aria-label="Close homepage preview"
                  className="w-8 h-8 rounded-lg border border-neutral-200 bg-white flex items-center justify-center text-neutral-500 hover:text-neutral-900 cursor-pointer"
                >
                  <XIcon size={16} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {disabledSelectedCount > 0 && (
                <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  Note: {disabledSelectedCount} selected item(s) are currently disabled or draft, so visitors will only see the {previewItems.length} active card(s) below.
                </div>
              )}

              <div
                className={`mx-auto rounded-2xl border border-neutral-200/70 bg-canvas transition-all ${
                  previewViewport === "mobile"
                    ? "max-w-[390px]"
                    : previewViewport === "tablet"
                    ? "max-w-[768px]"
                    : "w-full"
                }`}
              >
                <OurClientsSaySection
                  reviews={previewItems}
                  showEmptyState={true}
                  previewViewport={previewViewport}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
