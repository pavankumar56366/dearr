"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type {
  AdminMarketingReview,
  HomepageMarketingItem,
  MarketingReviewStatus,
} from "@/lib/admin-reviews";
import { isUploadPath } from "@/lib/product-image";
import { ShowcaseCard } from "@/components/customer/home/OurClientsSaySection";
import {
  CheckCircleIcon,
  CheckIcon,
  EditIcon,
  EyeIcon,
  PackageIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
  BanIcon,
  ClockIcon,
} from "../AdminIcons";

interface MarketingReviewsSectionProps {
  marketingReviews: AdminMarketingReview[];
  draftSelectedKeys: string[];
  onToggleHomepageSelect: (id: string) => void;
  onCreateNew: () => void;
  onEdit: (item: AdminMarketingReview) => void;
  onQuickStatusChange: (item: AdminMarketingReview, nextStatus: MarketingReviewStatus) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

function renderMarketingStatusBadge(status: MarketingReviewStatus) {
  switch (status) {
    case "published":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
          <CheckCircleIcon size={12} className="text-emerald-600" />
          <span>Published</span>
        </span>
      );
    case "draft":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
          <ClockIcon size={12} className="text-amber-600" />
          <span>Draft</span>
        </span>
      );
    case "disabled":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200">
          <BanIcon size={12} className="text-rose-600" />
          <span>Disabled</span>
        </span>
      );
  }
}

export function MarketingReviewsSection({
  marketingReviews,
  draftSelectedKeys,
  onToggleHomepageSelect,
  onCreateNew,
  onEdit,
  onQuickStatusChange,
  onDelete,
}: MarketingReviewsSectionProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | MarketingReviewStatus>("ALL");
  const [previewItem, setPreviewItem] = useState<AdminMarketingReview | null>(null);
  const [itemToDelete, setItemToDelete] = useState<AdminMarketingReview | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return marketingReviews.filter((item) => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.content} ${item.productName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [marketingReviews, search, statusFilter]);

  const toPreviewCard = (item: AdminMarketingReview): HomepageMarketingItem => ({
    kind: "marketing",
    id: item.id,
    productId: item.productId,
    productSlug: item.productAvailable ? item.productSlug : null,
    productName: item.productName,
    productImage: item.productExists ? item.productImage || null : null,
    productAvailable: Boolean(item.productAvailable),
    title: item.title,
    content: item.content,
    badgeLabel: item.badgeLabel,
    mediaUrl: item.mediaUrl,
    homepageSortOrder: item.homepageSortOrder,
  });

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="p-4 rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <SearchIcon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search marketing title, benefits copy, or linked product..."
              aria-label="Search marketing reviews"
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-neutral-200 bg-canvas text-xs text-neutral-800 focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | MarketingReviewStatus)}
            aria-label="Filter marketing reviews by status"
            className="h-10 px-3 rounded-xl border border-neutral-200 bg-canvas text-xs font-semibold text-neutral-700 cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="px-4 py-2.5 rounded-xl bg-primary hover:bg-[#91BC7A] text-neutral-900 text-xs font-bold shadow-xs transition-all cursor-pointer shrink-0"
        >
          + Create Marketing Review
        </button>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-surface border border-neutral-200/80 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#f4f7f2] text-[#30482e] flex items-center justify-center mx-auto">
            <PackageIcon size={22} />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold text-neutral-900">
              {marketingReviews.length === 0 ? "No marketing highlights yet" : "No matching marketing highlights"}
            </h3>
            <p className="text-xs text-neutral-500 max-w-md mx-auto">
              Create promotional cards for new launches or featured products. They link directly to the product page and display a transparent Promotional or Brand Highlight badge.
            </p>
          </div>
          {marketingReviews.length === 0 && (
            <button
              type="button"
              onClick={onCreateNew}
              className="px-4 py-2 rounded-xl bg-primary hover:bg-[#91BC7A] text-neutral-900 text-xs font-bold cursor-pointer"
            >
              + Create Marketing Review
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200/80 bg-neutral-50/75 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  <th className="py-3.5 pl-6 pr-4">Promotional Content</th>
                  <th className="py-3.5 px-4">Linked Product</th>
                  <th className="py-3.5 px-4">Label</th>
                  <th className="py-3.5 px-4 text-center">Homepage</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 pl-4 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {filtered.map((item) => {
                  const key = `marketing:${item.id}`;
                  const draftIdx = draftSelectedKeys.indexOf(key);
                  const isSelected = draftIdx !== -1;

                  return (
                    <tr key={item.id} className="hover:bg-neutral-50/60 transition-colors">
                      <td className="py-4 pl-6 pr-4 max-w-sm">
                        <div className="flex items-start gap-3">
                          {item.mediaUrl && (
                            <div className="relative w-10 h-10 rounded-full overflow-hidden border border-neutral-200 shrink-0">
                              <Image
                                src={item.mediaUrl}
                                alt={item.title}
                                fill
                                unoptimized={isUploadPath(item.mediaUrl)}
                                sizes="40px"
                                className="object-cover"
                              />
                            </div>
                          )}
                          <div className="min-w-0 space-y-1">
                            <p className="font-bold text-neutral-900 line-clamp-1">{item.title}</p>
                            <p className="text-[11px] text-neutral-500 line-clamp-2">{item.content}</p>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-4 max-w-[210px]">
                        {item.productExists && item.productSlug ? (
                          <Link
                            href={`/admin/products/${item.productSlug}/edit`}
                            className="flex items-center gap-2 group"
                          >
                            <div className="w-8 h-8 rounded-lg bg-neutral-100 border border-neutral-200/70 overflow-hidden relative shrink-0 flex items-center justify-center text-neutral-400">
                              {item.productImage ? (
                                <Image
                                  src={item.productImage}
                                  alt={item.productName}
                                  fill
                                  unoptimized={isUploadPath(item.productImage)}
                                  sizes="32px"
                                  className="object-cover"
                                />
                              ) : (
                                <PackageIcon size={14} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <span className="font-medium text-neutral-800 group-hover:text-primary-dark line-clamp-2">
                                {item.productName}
                              </span>
                              {!item.productIsActive && (
                                <span className="block text-[10px] text-amber-700 font-semibold">
                                  Inactive
                                </span>
                              )}
                            </div>
                          </Link>
                        ) : (
                          <span className="text-neutral-400 italic text-[11px]">Product unavailable</span>
                        )}
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#f4f7f2] text-[#30482e] border border-[#dce6d5]">
                          {item.badgeLabel}
                        </span>
                      </td>

                      <td className="py-4 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleHomepageSelect(item.id)}
                          className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border cursor-pointer ${
                            isSelected
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : "bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-100"
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <CheckIcon size={11} className="text-emerald-600" />
                              <span>#{draftIdx + 1}</span>
                            </>
                          ) : (
                            <span>+ Feature</span>
                          )}
                        </button>
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {renderMarketingStatusBadge(item.status)}
                          <button
                            type="button"
                            onClick={() =>
                              void onQuickStatusChange(
                                item,
                                item.status === "published" ? "disabled" : "published"
                              )
                            }
                            className="text-[10px] font-bold text-neutral-500 hover:text-neutral-900 underline cursor-pointer"
                          >
                            {item.status === "published" ? "Disable" : "Publish"}
                          </button>
                        </div>
                      </td>

                      <td className="py-4 pl-4 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            aria-label={`Preview marketing review ${item.title}`}
                            className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-600 hover:text-neutral-900 cursor-pointer"
                            title="Preview card"
                          >
                            <EyeIcon size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            aria-label={`Edit marketing review ${item.title}`}
                            className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-600 hover:text-neutral-900 cursor-pointer"
                            title="Edit"
                          >
                            <EditIcon size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setItemToDelete(item)}
                            aria-label={`Delete marketing review ${item.title}`}
                            className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 cursor-pointer"
                            title="Delete"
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

          {/* Mobile Cards */}
          <div className="lg:hidden space-y-3">
            {filtered.map((item) => {
              const key = `marketing:${item.id}`;
              const draftIdx = draftSelectedKeys.indexOf(key);
              const isSelected = draftIdx !== -1;

              return (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#f4f7f2] text-[#30482e] border border-[#dce6d5]">
                        {item.badgeLabel}
                      </span>
                      <h3 className="font-bold text-sm text-neutral-900">{item.title}</h3>
                    </div>
                    {renderMarketingStatusBadge(item.status)}
                  </div>

                  <p className="text-xs text-neutral-600 line-clamp-3">{item.content}</p>

                  <div className="text-xs pt-2 border-t border-neutral-100 flex items-center justify-between gap-2">
                    <span className="text-neutral-500 font-medium truncate">
                      {item.productName}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleHomepageSelect(item.id)}
                        className={`text-[10px] font-bold px-2 py-1 rounded-full border cursor-pointer ${
                          isSelected
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-white text-neutral-600 border-neutral-200"
                        }`}
                      >
                        {isSelected ? `Homepage #${draftIdx + 1}` : "+ Feature"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onQuickStatusChange(
                            item,
                            item.status === "published" ? "disabled" : "published"
                          )
                        }
                        className="text-[10px] font-bold px-2 py-1 rounded-full border border-neutral-200 bg-white text-neutral-700 cursor-pointer"
                      >
                        {item.status === "published" ? "Disable" : "Publish"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        className="text-[10px] font-bold px-2 py-1 rounded-full border border-neutral-200 bg-white text-neutral-700 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setItemToDelete(item)}
                        className="text-[10px] font-bold px-2 py-1 rounded-full border border-rose-200 bg-rose-50 text-rose-700 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Single Card Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="single-marketing-preview-title"
        >
          <div className="bg-canvas rounded-2xl border border-neutral-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
              <h3 id="single-marketing-preview-title" className="text-sm font-bold text-neutral-900">
                Marketing Card Preview
              </h3>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="w-8 h-8 rounded-lg border border-neutral-200 bg-white flex items-center justify-center text-neutral-500 cursor-pointer"
              >
                <XIcon size={16} />
              </button>
            </div>
            <div className="max-w-[300px] mx-auto py-2">
              <ShowcaseCard item={toPreviewCard(previewItem)} disableFloat={true} />
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-marketing-title"
        >
          <div className="bg-surface rounded-2xl border border-neutral-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <h3 id="delete-marketing-title" className="text-base font-bold text-neutral-900">
              Delete Marketing Review?
            </h3>
            <p className="text-xs text-neutral-600 leading-relaxed">
              This will permanently remove &ldquo;{itemToDelete.title}&rdquo;. The associated product{" "}
              <strong>{itemToDelete.productName}</strong> will remain untouched.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setItemToDelete(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  try {
                    setDeleting(true);
                    await onDelete(itemToDelete.id);
                    setItemToDelete(null);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {deleting ? "Deleting..." : "Delete Highlight"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
