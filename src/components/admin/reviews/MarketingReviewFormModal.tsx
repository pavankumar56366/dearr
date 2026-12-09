"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import type {
  AdminMarketingReview,
  HomepageMarketingItem,
  MarketingBadgeLabel,
  MarketingReviewStatus,
} from "@/lib/admin-reviews";
import { getProductPrimaryImage, isUploadPath } from "@/lib/product-image";
import { ShowcaseCard } from "@/components/customer/home/OurClientsSaySection";
import {
  CheckCircleIcon,
  ExternalLinkIcon,
  PackageIcon,
  SearchIcon,
  XIcon,
  AlertCircleIcon,
} from "../AdminIcons";

interface CatalogProductOption {
  id: string;
  name: string;
  slug: string;
  price: number;
  isActive: boolean;
  images?: Array<{ url?: string; storagePath?: string } | string>;
  image?: string;
}

interface MarketingReviewFormModalProps {
  isOpen: boolean;
  editingItem: AdminMarketingReview | null;
  onClose: () => void;
  onSaved: (saved: AdminMarketingReview) => void;
}

export function MarketingReviewFormModal({
  isOpen,
  editingItem,
  onClose,
  onSaved,
}: MarketingReviewFormModalProps) {
  const [products, setProducts] = useState<CatalogProductOption[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState("");

  const [selectedProductId, setSelectedProductId] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [badgeLabel, setBadgeLabel] = useState<MarketingBadgeLabel>("Promotional");
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [showOnHomepage, setShowOnHomepage] = useState(true);

  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    setFormError(null);
    if (editingItem) {
      setSelectedProductId(editingItem.productId);
      setTitle(editingItem.title);
      setContent(editingItem.content);
      setBadgeLabel(editingItem.badgeLabel);
      setMediaUrl(editingItem.mediaUrl);
      setShowOnHomepage(editingItem.showOnHomepage);
    } else {
      setSelectedProductId("");
      setTitle("");
      setContent("");
      setBadgeLabel("Promotional");
      setMediaUrl(null);
      setShowOnHomepage(true);
    }
    setProductSearch("");
  }, [isOpen, editingItem]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    async function loadCatalogProducts() {
      try {
        setLoadingProducts(true);
        setProductsError(null);
        const res = await fetch("/api/admin/products?pageSize=100");
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok || !Array.isArray(data.products)) {
          throw new Error(data?.error || "Failed to load catalog products");
        }
        if (active) {
          const sorted = [...data.products].sort(
            (a: CatalogProductOption, b: CatalogProductOption) =>
              Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name)
          );
          setProducts(sorted);
        }
      } catch (err: any) {
        if (active) setProductsError(err?.message || "Failed to load catalog products");
      } finally {
        if (active) setLoadingProducts(false);
      }
    }

    void loadCatalogProducts();
    return () => {
      active = false;
    };
  }, [isOpen]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const selectedProduct = useMemo(() => {
    if (!selectedProductId) return null;
    return products.find((p) => p.id === selectedProductId) || null;
  }, [products, selectedProductId]);

  const resolvedProductImage = useMemo(() => {
    if (selectedProduct) {
      return getProductPrimaryImage(selectedProduct, "") || null;
    }
    if (editingItem && editingItem.productId === selectedProductId) {
      return editingItem.productExists ? editingItem.productImage || null : null;
    }
    return null;
  }, [selectedProduct, editingItem, selectedProductId]);

  const resolvedProductName =
    selectedProduct?.name ||
    (editingItem?.productId === selectedProductId ? editingItem.productName : "Select a product");

  const resolvedProductSlug =
    selectedProduct?.slug ||
    (editingItem?.productId === selectedProductId ? editingItem.productSlug : null);

  const resolvedProductAvailable = selectedProduct
    ? Boolean(selectedProduct.isActive && selectedProduct.slug)
    : Boolean(editingItem?.productId === selectedProductId && editingItem.productAvailable);

  const previewCardItem: HomepageMarketingItem = {
    kind: "marketing",
    id: editingItem?.id || "preview-marketing",
    productId: selectedProductId || "preview-product",
    productSlug: resolvedProductAvailable ? resolvedProductSlug : null,
    productName: resolvedProductName,
    productImage: resolvedProductImage,
    productAvailable: resolvedProductAvailable,
    title: title.trim() || "Your Promotional Display Title",
    content:
      content.trim() ||
      "Write concise promotional highlights explaining key craft details, finish, or gifting value.",
    badgeLabel,
    mediaUrl,
    homepageSortOrder: 0,
  };

  if (!isOpen) return null;

  const handleUploadOptionalImage = async (file?: File | null) => {
    if (!file) return;
    try {
      setIsUploadingImage(true);
      setFormError(null);
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/admin/products/images", {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.image?.url) {
        throw new Error(data?.error || "Failed to upload image");
      }
      setMediaUrl(data.image.url);
    } catch (err: any) {
      setFormError(err?.message || "Failed to upload image");
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSubmit = async (targetStatus: MarketingReviewStatus) => {
    setFormError(null);

    if (!selectedProductId.trim()) {
      setFormError("Please select an existing product to link this marketing card.");
      return;
    }
    if (!title.trim()) {
      setFormError("Display title is required.");
      return;
    }
    if (!content.trim()) {
      setFormError("Promotional content is required.");
      return;
    }

    try {
      setIsSaving(true);
      const endpoint = editingItem
        ? `/api/admin/marketing-reviews/${editingItem.id}`
        : "/api/admin/marketing-reviews";
      const method = editingItem ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProductId,
          title: title.trim(),
          content: content.trim(),
          badgeLabel,
          mediaUrl,
          status: targetStatus,
          showOnHomepage,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.marketingReview) {
        throw new Error(data?.error || "Failed to save marketing review");
      }

      onSaved(data.marketingReview);
    } catch (err: any) {
      setFormError(err?.message || "Failed to save marketing review");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="marketing-modal-title"
    >
      <div className="bg-surface rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 bg-white">
          <div>
            <h2 id="marketing-modal-title" className="font-display text-lg font-bold text-neutral-900">
              {editingItem ? "Edit Marketing Review" : "Create Marketing Review"}
            </h2>
            <p className="text-xs text-neutral-500">
              Feature new or highlighted products with transparent promotional copy — never fake customer ratings.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close marketing review modal"
            className="w-8 h-8 rounded-lg border border-neutral-200 flex items-center justify-center text-neutral-500 hover:text-neutral-900 cursor-pointer"
          >
            <XIcon size={16} />
          </button>
        </div>

        {/* Body Grid: Form + Live Preview */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Form Column */}
          <div className="lg:col-span-7 space-y-4">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircleIcon size={16} className="text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* 1. Product Association Picker */}
            <div className="space-y-2">
              <label htmlFor="marketing-product-select" className="block text-xs font-bold text-neutral-800">
                Associated Product <span className="text-rose-600">*</span>
              </label>

              <div className="relative">
                <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Filter products by name or slug..."
                  className="w-full h-9 pl-8 pr-3 rounded-xl border border-neutral-200 bg-canvas text-xs text-neutral-800 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <select
                id="marketing-product-select"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                disabled={loadingProducts}
                className="w-full h-10 px-3 rounded-xl border border-neutral-200 bg-white text-xs font-semibold text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
              >
                <option value="">
                  {loadingProducts ? "Loading products..." : "-- Select an existing product --"}
                </option>
                {filteredProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.slug}){!p.isActive ? " [Inactive]" : ""}
                  </option>
                ))}
              </select>

              {productsError && (
                <p className="text-[11px] text-rose-600">{productsError}</p>
              )}

              {/* Live Associated Product Confirmation Box */}
              {selectedProductId && (
                <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative w-10 h-10 rounded-lg bg-white border border-neutral-200 overflow-hidden shrink-0 flex items-center justify-center text-neutral-400">
                      {resolvedProductImage ? (
                        <Image
                          src={resolvedProductImage}
                          alt={resolvedProductName}
                          fill
                          unoptimized={isUploadPath(resolvedProductImage)}
                          sizes="40px"
                          className="object-cover"
                        />
                      ) : (
                        <PackageIcon size={16} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-neutral-900 truncate">{resolvedProductName}</p>
                      <p className="text-[11px] font-mono text-neutral-500 truncate">
                        {resolvedProductSlug ? `/product/${resolvedProductSlug}` : "No public URL (inactive)"}
                      </p>
                    </div>
                  </div>

                  {resolvedProductAvailable && resolvedProductSlug && (
                    <a
                      href={`/product/${encodeURIComponent(resolvedProductSlug)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-bold text-primary-dark hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Open</span>
                      <ExternalLinkIcon size={12} />
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* 2. Display Title */}
            <div className="space-y-1.5">
              <label htmlFor="marketing-title-input" className="block text-xs font-bold text-neutral-800">
                Display Title <span className="text-rose-600">*</span>
              </label>
              <input
                id="marketing-title-input"
                type="text"
                maxLength={255}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Crafted for Warm Desk Lighting & Daily Gifting"
                className="w-full h-10 px-3 rounded-xl border border-neutral-200 bg-white text-xs text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            {/* 3. Promotional Content */}
            <div className="space-y-1.5">
              <label htmlFor="marketing-content-input" className="block text-xs font-bold text-neutral-800">
                Promotional Content (Features &amp; Benefits) <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="marketing-content-input"
                rows={4}
                maxLength={2000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Highlight materials, print precision, gifting occasions, and tactile finish..."
                className="w-full p-3 rounded-xl border border-neutral-200 bg-white text-xs text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none"
              />
            </div>

            {/* 4. Label & Optional Highlight Image */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="marketing-badge-select" className="block text-xs font-bold text-neutral-800">
                  Transparency Label
                </label>
                <select
                  id="marketing-badge-select"
                  value={badgeLabel}
                  onChange={(e) => setBadgeLabel(e.target.value as MarketingBadgeLabel)}
                  className="w-full h-10 px-3 rounded-xl border border-neutral-200 bg-white text-xs font-semibold text-neutral-800 focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                >
                  <option value="Promotional">Promotional</option>
                  <option value="Brand Highlight">Brand Highlight</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-neutral-800">
                  Optional Card Badge Image
                </span>
                <div className="flex items-center gap-2">
                  <label className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-bold text-neutral-800 cursor-pointer">
                    {isUploadingImage ? "Uploading..." : mediaUrl ? "Replace Image" : "Upload Image"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={isUploadingImage}
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        void handleUploadOptionalImage(f);
                      }}
                    />
                  </label>
                  {mediaUrl && (
                    <button
                      type="button"
                      onClick={() => setMediaUrl(null)}
                      className="text-xs font-semibold text-neutral-500 hover:text-rose-600 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 5. Homepage Display Checkbox */}
            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-canvas border border-neutral-200/80 cursor-pointer">
              <input
                type="checkbox"
                checked={showOnHomepage}
                onChange={(e) => setShowOnHomepage(e.target.checked)}
                className="h-4 w-4 rounded border-neutral-300 text-primary focus:ring-primary"
              />
              <span className="text-xs font-semibold text-neutral-800">
                Feature on Homepage (&ldquo;Our Clients Say&rdquo;) when published
              </span>
            </label>
          </div>

          {/* Right Live Card Preview Column */}
          <div className="lg:col-span-5 flex flex-col justify-between p-5 rounded-2xl bg-canvas border border-neutral-200/80">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-4">
                Live Homepage Card Preview
              </span>
              <div className="max-w-[300px] mx-auto">
                <ShowcaseCard item={previewCardItem} disableFloat={true} />
              </div>
            </div>
            <p className="mt-4 text-[11px] text-neutral-500 text-center">
              Displays transparent <strong className="text-neutral-700">{badgeLabel}</strong> label, optional crest image, and direct link to the product page.
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-neutral-200 bg-white">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {editingItem && editingItem.status === "disabled" && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSubmit("disabled")}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-bold text-neutral-700 hover:bg-neutral-100 cursor-pointer"
              >
                Save Disabled
              </button>
            )}

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSubmit("draft")}
              className="px-4 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-bold text-neutral-800 cursor-pointer"
            >
              {isSaving ? "Saving..." : "Save Draft"}
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSubmit("published")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-[#91BC7A] text-neutral-900 text-xs font-bold shadow-xs cursor-pointer"
            >
              <CheckCircleIcon size={14} />
              <span>{isSaving ? "Publishing..." : "Publish Card"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
