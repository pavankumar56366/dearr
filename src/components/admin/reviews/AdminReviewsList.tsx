"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  AdminMarketingReview,
  AdminReview,
  HomepageSelectionRef,
  MarketingReviewStatus,
  ReviewStatus,
  getReviewMetrics,
} from "@/lib/admin-reviews";
import { isUploadPath } from "@/lib/product-image";
import { HomepageReviewsManager } from "./HomepageReviewsManager";
import { MarketingReviewFormModal } from "./MarketingReviewFormModal";
import { MarketingReviewsSection } from "./MarketingReviewsSection";
import { CustomerReviewsModerationPanel } from "./CustomerReviewsModerationPanel";
import {
  SearchIcon,
  XIcon,
  MoreVerticalIcon,
  EyeIcon,
  EditIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  StarIcon,
  BanIcon,
  ShieldAlertIcon,
  ClockIcon,
  PackageIcon,
  CheckIcon,
} from "../AdminIcons";
import { AdminReviewsSkeleton } from "./AdminReviewsSkeleton";

type RatingFilter = "ALL" | 1 | 2 | 3 | 4 | 5;
type PurchaseFilter = "ALL" | "VERIFIED" | "UNVERIFIED";
type DateFilter = "ALL" | "TODAY" | "7DAYS" | "30DAYS";
type HomepageFilter = "ALL" | "SELECTED" | "UNSELECTED";
type ManagementCategory = "customer" | "marketing";

function computeOrderedKeys(
  customerList: AdminReview[],
  marketingList: AdminMarketingReview[]
): string[] {
  const combined: Array<{ key: string; sortOrder: number; createdAt: string }> = [];
  for (const r of customerList) {
    if (r.showOnHomepage) {
      combined.push({
        key: `customer:${r.id}`,
        sortOrder: r.homepageSortOrder ?? 0,
        createdAt: r.createdAt,
      });
    }
  }
  for (const m of marketingList) {
    if (m.showOnHomepage) {
      combined.push({
        key: `marketing:${m.id}`,
        sortOrder: m.homepageSortOrder ?? 0,
        createdAt: m.createdAt,
      });
    }
  }
  return combined
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt))
    .map((x) => x.key);
}

export function AdminReviewsList() {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [marketingReviews, setMarketingReviews] = useState<AdminMarketingReview[]>([]);
  const [activeCategory, setActiveCategory] = useState<ManagementCategory>("customer");
  const [isMarketingModalOpen, setIsMarketingModalOpen] = useState(false);
  const [editingMarketingItem, setEditingMarketingItem] = useState<AdminMarketingReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<"ALL" | ReviewStatus>("ALL");
  const [selectedRating, setSelectedRating] = useState<RatingFilter>("ALL");
  const [selectedPurchase, setSelectedPurchase] = useState<PurchaseFilter>("ALL");
  const [selectedDateRange, setSelectedDateRange] = useState<DateFilter>("ALL");
  const [selectedHomepage, setSelectedHomepage] = useState<HomepageFilter>("ALL");

  // Draft Homepage Curation State ("Preview Before Publishing")
  const [draftSelectedKeys, setDraftSelectedKeys] = useState<string[]>([]);
  const [draftCustomerStatuses, setDraftCustomerStatuses] = useState<Record<string, ReviewStatus>>({});
  const [draftMarketingStatuses, setDraftMarketingStatuses] = useState<Record<string, MarketingReviewStatus>>({});
  const [isPublishingHomepage, setIsPublishingHomepage] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [showSkeletonDemo, setShowSkeletonDemo] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Status transition modal state
  const [reviewToModerate, setReviewToModerate] = useState<AdminReview | null>(null);
  const [targetStatus, setTargetStatus] = useState<ReviewStatus>("approved");
  const [moderationNote, setModerationNote] = useState("");

  // Edit Note Modal state
  const [reviewToEditNote, setReviewToEditNote] = useState<AdminReview | null>(null);
  const [adminNoteInput, setAdminNoteInput] = useState("");

  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  const fetchReviews = async () => {
    try {
      setLoading(true);
      setError(null);
      const [revRes, mktRes] = await Promise.all([
        fetch("/api/admin/reviews"),
        fetch("/api/admin/marketing-reviews"),
      ]);
      if (!revRes.ok) {
        if (revRes.status === 401 || revRes.status === 403) {
          throw new Error("Admin authorization required to view reviews.");
        }
        throw new Error("Failed to load customer reviews.");
      }
      const revData = await revRes.json();
      const loadedReviews: AdminReview[] = revData.reviews || [];
      let loadedMarketing: AdminMarketingReview[] = [];
      if (mktRes.ok) {
        const mktData = await mktRes.json().catch(() => null);
        loadedMarketing = mktData?.marketingReviews || [];
      }

      setReviews(loadedReviews);
      setMarketingReviews(loadedMarketing);
      setDraftSelectedKeys(computeOrderedKeys(loadedReviews, loadedMarketing));
      setDraftCustomerStatuses({});
      setDraftMarketingStatuses({});
      setPublishError(null);
    } catch (err: any) {
      setError(err.message || "Failed to load reviews.");
    } finally {
      setLoading(false);
    }
  };

  // Sync reviews on mount from real API
  useEffect(() => {
    fetchReviews();
  }, []);

  // Outside click & ESC listeners
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpenDropdownId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenDropdownId(null);
        setReviewToModerate(null);
        setReviewToEditNote(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Compute live metrics dynamically
  const metrics = useMemo(() => {
    return getReviewMetrics(reviews);
  }, [reviews]);

  // Check if any filter is active
  const isFiltered =
    searchQuery.trim() !== "" ||
    selectedStatus !== "ALL" ||
    selectedRating !== "ALL" ||
    selectedPurchase !== "ALL" ||
    selectedDateRange !== "ALL" ||
    selectedHomepage !== "ALL";

  // Filter reset
  const handleClearAllFilters = () => {
    setSearchQuery("");
    setSelectedStatus("ALL");
    setSelectedRating("ALL");
    setSelectedPurchase("ALL");
    setSelectedDateRange("ALL");
    setSelectedHomepage("ALL");
  };

  // Ordered saved keys from MySQL
  const savedSelectedKeys = useMemo(() => {
    return computeOrderedKeys(reviews, marketingReviews);
  }, [reviews, marketingReviews]);

  const hasUnsavedHomepageChanges = useMemo(() => {
    if (draftSelectedKeys.length !== savedSelectedKeys.length) return true;
    for (let i = 0; i < draftSelectedKeys.length; i++) {
      if (draftSelectedKeys[i] !== savedSelectedKeys[i]) return true;
    }
    for (const [id, status] of Object.entries(draftCustomerStatuses)) {
      const current = reviews.find((r) => r.id === id);
      if (current && current.status !== status) return true;
    }
    for (const [id, status] of Object.entries(draftMarketingStatuses)) {
      const current = marketingReviews.find((m) => m.id === id);
      if (current && current.status !== status) return true;
    }
    return false;
  }, [draftSelectedKeys, savedSelectedKeys, draftCustomerStatuses, draftMarketingStatuses, reviews, marketingReviews]);

  const handleToggleKey = (key: string) => {
    setDraftSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleMoveHomepageItem = (key: string, direction: -1 | 1) => {
    setDraftSelectedKeys((prev) => {
      const idx = prev.indexOf(key);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const handleToggleDraftEnable = (kind: "customer" | "marketing", id: string) => {
    if (kind === "customer") {
      const rev = reviews.find((r) => r.id === id);
      if (!rev) return;
      const current = draftCustomerStatuses[id] ?? rev.status;
      setDraftCustomerStatuses((prev) => ({
        ...prev,
        [id]: current === "approved" ? "rejected" : "approved",
      }));
      return;
    }
    const mkt = marketingReviews.find((m) => m.id === id);
    if (!mkt) return;
    const current = draftMarketingStatuses[id] ?? mkt.status;
    setDraftMarketingStatuses((prev) => ({
      ...prev,
      [id]: current === "published" ? "disabled" : "published",
    }));
  };

  const handleDiscardHomepageDraft = () => {
    setDraftSelectedKeys(savedSelectedKeys);
    setDraftCustomerStatuses({});
    setDraftMarketingStatuses({});
    setPublishError(null);
  };

  const handlePublishHomepageDraft = async () => {
    try {
      setIsPublishingHomepage(true);
      setPublishError(null);
      const cleanCustomerOverrides: Record<string, ReviewStatus> = {};
      for (const [id, st] of Object.entries(draftCustomerStatuses)) {
        const current = reviews.find((r) => r.id === id);
        if (current && current.status !== st) {
          cleanCustomerOverrides[id] = st;
        }
      }
      const cleanMarketingOverrides: Record<string, MarketingReviewStatus> = {};
      for (const [id, st] of Object.entries(draftMarketingStatuses)) {
        const current = marketingReviews.find((m) => m.id === id);
        if (current && current.status !== st) {
          cleanMarketingOverrides[id] = st;
        }
      }

      const selectedItems: HomepageSelectionRef[] = draftSelectedKeys
        .map((key) => {
          const [kind, ...rest] = key.split(":");
          const id = rest.join(":");
          if ((kind === "customer" || kind === "marketing") && id) {
            return { kind, id } as HomepageSelectionRef;
          }
          return null;
        })
        .filter((v): v is HomepageSelectionRef => Boolean(v));

      const res = await fetch("/api/admin/reviews/homepage", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedItems,
          customerStatusOverrides: cleanCustomerOverrides,
          marketingStatusOverrides: cleanMarketingOverrides,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Failed to publish homepage reviews.");
      }

      const updatedReviews: AdminReview[] = data.reviews || [];
      const updatedMarketing: AdminMarketingReview[] = data.marketingReviews || [];
      setReviews(updatedReviews);
      setMarketingReviews(updatedMarketing);
      setDraftSelectedKeys(computeOrderedKeys(updatedReviews, updatedMarketing));
      setDraftCustomerStatuses({});
      setDraftMarketingStatuses({});
      showToast("Homepage showcase published live!");
    } catch (err: any) {
      setPublishError(err?.message || "Failed to publish homepage reviews.");
    } finally {
      setIsPublishingHomepage(false);
    }
  };

  const handleQuickToggleStatus = async (review: AdminReview) => {
    const nextStatus: ReviewStatus =
      review.status === "approved" ? "rejected" : "approved";
    try {
      const res = await fetch(`/api/admin/reviews/${review.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.review) {
        throw new Error(data?.error || "Failed to update review visibility");
      }
      setReviews((prev) =>
        prev.map((r) => (r.id === data.review.id ? data.review : r))
      );
      setDraftCustomerStatuses((prev) => {
        if (!(review.id in prev)) return prev;
        const copy = { ...prev };
        delete copy[review.id];
        return copy;
      });
      showToast(
        nextStatus === "approved"
          ? "Review enabled & live changes synced"
          : "Review disabled & hidden from storefront"
      );
    } catch (err: any) {
      showToast(err?.message || "Failed to toggle review status");
    }
  };

  const handleSavedMarketingReview = (saved: AdminMarketingReview) => {
    setMarketingReviews((prev) => {
      const exists = prev.some((m) => m.id === saved.id);
      return exists ? prev.map((m) => (m.id === saved.id ? saved : m)) : [saved, ...prev];
    });
    const key = `marketing:${saved.id}`;
    setDraftSelectedKeys((prev) => {
      if (saved.showOnHomepage) {
        return prev.includes(key) ? prev : [...prev, key];
      }
      return prev.filter((k) => k !== key);
    });
    setDraftMarketingStatuses((prev) => {
      if (!(saved.id in prev)) return prev;
      const copy = { ...prev };
      delete copy[saved.id];
      return copy;
    });
    setIsMarketingModalOpen(false);
    setEditingMarketingItem(null);
    showToast(
      saved.status === "published"
        ? "Marketing highlight published cleanly"
        : "Marketing highlight saved"
    );
  };

  const handleQuickMarketingStatus = async (
    item: AdminMarketingReview,
    nextStatus: MarketingReviewStatus
  ) => {
    try {
      const res = await fetch(`/api/admin/marketing-reviews/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.marketingReview) {
        throw new Error(data?.error || "Failed to update marketing review");
      }
      setMarketingReviews((prev) =>
        prev.map((m) => (m.id === data.marketingReview.id ? data.marketingReview : m))
      );
      setDraftMarketingStatuses((prev) => {
        if (!(item.id in prev)) return prev;
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      showToast(
        nextStatus === "published"
          ? "Marketing highlight published"
          : "Marketing highlight disabled"
      );
    } catch (err: any) {
      showToast(err?.message || "Failed to update marketing status");
    }
  };

  const handleDeleteMarketingReview = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/marketing-reviews/${id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Failed to delete marketing review");
      }
      setMarketingReviews((prev) => prev.filter((m) => m.id !== id));
      setDraftSelectedKeys((prev) => prev.filter((k) => k !== `marketing:${id}`));
      showToast("Marketing highlight deleted");
    } catch (err: any) {
      showToast(err?.message || "Failed to delete marketing review");
    }
  };

  const handleUploadAvatar = async (reviewId: string, file: File) => {
    try {
      const formData = new FormData();
      formData.append("file", file);
      const uploadRes = await fetch("/api/admin/products/images", {
        method: "POST",
        body: formData,
      });
      const uploadData = await uploadRes.json().catch(() => null);
      if (!uploadRes.ok || !uploadData?.ok || !uploadData?.image?.url) {
        throw new Error(uploadData?.error || "Failed to upload customer photo");
      }

      const patchRes = await fetch(`/api/admin/reviews/${reviewId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerAvatarUrl: uploadData.image.url }),
      });
      const patchData = await patchRes.json().catch(() => null);
      if (!patchRes.ok || !patchData?.ok || !patchData?.review) {
        throw new Error(patchData?.error || "Failed to save customer photo");
      }
      setReviews((prev) =>
        prev.map((r) => (r.id === patchData.review.id ? patchData.review : r))
      );
      showToast("Customer profile photo updated");
    } catch (err: any) {
      showToast(err?.message || "Failed to upload customer photo");
    }
  };

  const handleRemoveAvatar = async (reviewId: string) => {
    try {
      const patchRes = await fetch(`/api/admin/reviews/${reviewId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerAvatarUrl: null }),
      });
      const patchData = await patchRes.json().catch(() => null);
      if (!patchRes.ok || !patchData?.ok || !patchData?.review) {
        throw new Error(patchData?.error || "Failed to remove customer photo");
      }
      setReviews((prev) =>
        prev.map((r) => (r.id === patchData.review.id ? patchData.review : r))
      );
      showToast("Customer profile photo reset to initials");
    } catch (err: any) {
      showToast(err?.message || "Failed to reset customer photo");
    }
  };

  // Composable filter logic
  const filteredReviews = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const now = new Date();

    return reviews.filter((review) => {
      // 1. Instant Text Search across Product name, Customer name, Email, Review title, Comment
      if (q) {
        const prodMatch = review.productName.toLowerCase().includes(q);
        const custMatch = review.customerName.toLowerCase().includes(q);
        const emailMatch = review.customerEmail.toLowerCase().includes(q);
        const titleMatch = review.title.toLowerCase().includes(q);
        const commentMatch = review.comment.toLowerCase().includes(q);

        if (
          !prodMatch &&
          !custMatch &&
          !emailMatch &&
          !titleMatch &&
          !commentMatch
        ) {
          return false;
        }
      }

      // 2. Status Filter
      if (selectedStatus !== "ALL" && review.status !== selectedStatus) {
        return false;
      }

      // 3. Rating Filter
      if (selectedRating !== "ALL" && review.rating !== selectedRating) {
        return false;
      }

      // 4. Purchase Verification Filter
      if (selectedPurchase === "VERIFIED" && !review.verifiedPurchase) {
        return false;
      }
      if (selectedPurchase === "UNVERIFIED" && review.verifiedPurchase) {
        return false;
      }

      // 5. Date Filter (Timezone-safe)
      if (selectedDateRange !== "ALL") {
        const revDate = new Date(review.createdAt);
        if (isNaN(revDate.getTime())) return false;

        if (selectedDateRange === "TODAY") {
          const isToday =
            revDate.getDate() === now.getDate() &&
            revDate.getMonth() === now.getMonth() &&
            revDate.getFullYear() === now.getFullYear();
          if (!isToday) return false;
        } else if (selectedDateRange === "7DAYS") {
          const diffMs = now.getTime() - revDate.getTime();
          const diffDays = diffMs / (1000 * 60 * 60 * 24);
          if (diffDays > 7 || diffDays < 0) return false;
        } else if (selectedDateRange === "30DAYS") {
          const diffMs = now.getTime() - revDate.getTime();
          const diffDays = diffMs / (1000 * 60 * 60 * 24);
          if (diffDays > 30 || diffDays < 0) return false;
        }
      }

      // 6. Homepage Filter
      if (selectedHomepage === "SELECTED" && !draftSelectedKeys.includes(`customer:${review.id}`)) {
        return false;
      }
      if (selectedHomepage === "UNSELECTED" && draftSelectedKeys.includes(`customer:${review.id}`)) {
        return false;
      }

      return true;
    });
  }, [
    reviews,
    searchQuery,
    selectedStatus,
    selectedRating,
    selectedPurchase,
    selectedDateRange,
    selectedHomepage,
    draftSelectedKeys,
  ]);

  // Open moderation modal
  const handleOpenModerationModal = (
    review: AdminReview,
    status: ReviewStatus
  ) => {
    setOpenDropdownId(null);
    setReviewToModerate(review);
    setTargetStatus(status);
    setModerationNote(review.adminNote || "");
  };

  // Confirm moderation status update via API
  const handleConfirmModeration = async () => {
    if (!reviewToModerate) return;

    try {
      const res = await fetch(`/api/admin/reviews/${reviewToModerate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: targetStatus,
          adminNote: moderationNote.trim() || undefined,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to update review status");
      }

      const data = await res.json();
      if (data.ok && data.review) {
        setReviews((prev) =>
          prev.map((r) => (r.id === data.review.id ? data.review : r))
        );
        showToast(
          `Review marked as ${targetStatus.toUpperCase()}`
        );
      }
    } catch (err: any) {
      showToast(err.message || "Failed to update review status");
    } finally {
      setReviewToModerate(null);
    }
  };

  // Open Edit Note Modal
  const handleOpenEditNote = (review: AdminReview) => {
    setOpenDropdownId(null);
    setReviewToEditNote(review);
    setAdminNoteInput(review.adminNote || "");
  };

  // Save Admin Note via API
  const handleSaveAdminNote = async () => {
    if (!reviewToEditNote) return;

    try {
      const res = await fetch(`/api/admin/reviews/${reviewToEditNote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminNote: adminNoteInput.trim() || undefined,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to update admin note");
      }

      const data = await res.json();
      if (data.ok && data.review) {
        setReviews((prev) =>
          prev.map((r) => (r.id === data.review.id ? data.review : r))
        );
        showToast("Admin moderation note updated");
      }
    } catch (err: any) {
      showToast(err.message || "Failed to update admin note");
    } finally {
      setReviewToEditNote(null);
    }
  };

  // Helper date formatter
  const formatDate = (isoString?: string) => {
    if (!isoString) return "Unknown";
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return isoString;
      return d.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return isoString;
    }
  };

  // Render Status Badge
  const renderStatusBadge = (status: ReviewStatus) => {
    switch (status) {
      case "approved":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircleIcon size={12} className="text-emerald-600 shrink-0" />
            <span>Approved</span>
          </span>
        );
      case "pending":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <ClockIcon size={12} className="text-amber-600 shrink-0" />
            <span>Pending</span>
          </span>
        );
      case "flagged":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-800 border border-purple-200">
            <ShieldAlertIcon size={12} className="text-purple-600 shrink-0" />
            <span>Flagged</span>
          </span>
        );
      case "rejected":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200">
            <BanIcon size={12} className="text-rose-600 shrink-0" />
            <span>Rejected</span>
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-neutral-100 text-neutral-600 capitalize">
            {status}
          </span>
        );
    }
  };

  // Render Star Rating with accessible text
  const renderStarRating = (rating: number) => {
    return (
      <div
        className="flex items-center gap-1"
        aria-label={`${rating} out of 5 stars`}
        title={`${rating} out of 5 stars`}
      >
        <div className="flex items-center gap-0.5 text-amber-400">
          {[1, 2, 3, 4, 5].map((star) => (
            <StarIcon
              key={star}
              size={13}
              className={
                star <= rating
                  ? "fill-amber-400 text-amber-400"
                  : "text-neutral-200 fill-neutral-100"
              }
            />
          ))}
        </div>
        <span className="text-[11px] font-bold text-neutral-700 ml-1">
          {rating}.0
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 bg-neutral-900 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-2xl border border-neutral-700 animate-in slide-in-from-bottom-2 duration-200 flex items-center gap-2"
        >
          <CheckCircleIcon size={16} className="text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
            Reviews & Ratings
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 mt-1">
            Moderate customer product feedback, review ratings, and manage publication queues.
          </p>
        </div>

        {/* Header CTA + Skeleton Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingMarketingItem(null);
              setIsMarketingModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-primary hover:bg-[#91BC7A] text-neutral-900 text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            + Create Marketing Review
          </button>
          <button
            type="button"
            onClick={() => setShowSkeletonDemo(!showSkeletonDemo)}
            className="text-[11px] font-semibold text-neutral-400 hover:text-neutral-700 px-2.5 py-1.5 rounded-lg border border-dashed border-neutral-300 hover:bg-neutral-50 transition-colors cursor-pointer"
            title="Preview skeleton loading state"
          >
            {showSkeletonDemo ? "Hide Skeleton" : "Preview Skeleton"}
          </button>
        </div>
      </div>

      {loading || showSkeletonDemo ? (
        <AdminReviewsSkeleton />
      ) : error ? (
        <div className="p-8 rounded-2xl bg-surface border border-rose-200 text-center space-y-3">
          <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertCircleIcon size={20} />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-sm font-bold text-neutral-900">
              Failed to load reviews
            </h3>
            <p className="text-xs text-neutral-500 max-w-sm mx-auto">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => fetchReviews()}
            className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold transition-all cursor-pointer shadow-2xs"
          >
            Retry Loading
          </button>
        </div>
      ) : (
        <>
          {/* ====================================================================
              1. REVIEW METRIC CARDS (6 CARDS)
              ==================================================================== */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
            {/* Total Reviews */}
            <div className="p-4 rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">
                Total
              </span>
              <div className="text-2xl font-display font-bold text-neutral-900">
                {metrics.totalReviews}
              </div>
              <div className="text-[11px] text-neutral-500 font-medium">
                All submissions
              </div>
            </div>

            {/* Pending Reviews */}
            <div className="p-4 rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-amber-600 uppercase tracking-wider block">
                Pending
              </span>
              <div className="text-2xl font-display font-bold text-neutral-900">
                {metrics.pendingReviews}
              </div>
              <div className="text-[11px] text-neutral-500 font-medium">
                Needs moderation
              </div>
            </div>

            {/* Approved Reviews */}
            <div className="p-4 rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider block">
                Approved
              </span>
              <div className="text-2xl font-display font-bold text-neutral-900">
                {metrics.approvedReviews}
              </div>
              <div className="text-[11px] text-neutral-500 font-medium">
                {metrics.homepageFeaturedReviews} live on homepage
              </div>
            </div>

            {/* Flagged Reviews */}
            <div className="p-4 rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-purple-600 uppercase tracking-wider block">
                Flagged
              </span>
              <div className="text-2xl font-display font-bold text-neutral-900">
                {metrics.flaggedReviews}
              </div>
              <div className="text-[11px] text-neutral-500 font-medium">
                Spam or alerts
              </div>
            </div>

            {/* Average Rating */}
            <div className="p-4 rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-amber-500 uppercase tracking-wider block">
                Avg Rating
              </span>
              <div className="text-2xl font-display font-bold text-neutral-900 flex items-center gap-1">
                <span>{metrics.averageRating}</span>
                <StarIcon size={18} className="fill-amber-400 text-amber-400" />
              </div>
              <div className="text-[11px] text-neutral-500 font-medium">
                Overall score
              </div>
            </div>

            {/* Verified Purchases */}
            <div className="p-4 rounded-2xl bg-surface border border-neutral-200/80 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wider block">
                Verified
              </span>
              <div className="text-2xl font-display font-bold text-neutral-900">
                {metrics.verifiedPurchases}
              </div>
              <div className="text-[11px] text-neutral-500 font-medium">
                Confirmed buyers
              </div>
            </div>
          </div>

          {/* ====================================================================
              1B. UNIFIED HOMEPAGE SHOWCASE CURATOR ("OUR CLIENTS SAY")
              ==================================================================== */}
          <HomepageReviewsManager
            reviews={reviews}
            marketingReviews={marketingReviews}
            draftSelectedKeys={draftSelectedKeys}
            draftCustomerStatuses={draftCustomerStatuses}
            draftMarketingStatuses={draftMarketingStatuses}
            hasUnsavedChanges={hasUnsavedHomepageChanges}
            isPublishing={isPublishingHomepage}
            publishError={publishError}
            onMoveItem={handleMoveHomepageItem}
            onDeselectItem={handleToggleKey}
            onToggleEnable={handleToggleDraftEnable}
            onUploadAvatar={handleUploadAvatar}
            onRemoveAvatar={handleRemoveAvatar}
            onEditMarketing={(item) => {
              setEditingMarketingItem(item);
              setIsMarketingModalOpen(true);
            }}
            onDiscardDraft={handleDiscardHomepageDraft}
            onPublishDraft={handlePublishHomepageDraft}
          />

          {/* ====================================================================
              1C. SEPARATE MANAGEMENT CATEGORY SWITCHER
              ==================================================================== */}
          <div
            role="tablist"
            aria-label="Review Management Categories"
            className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-neutral-100 border border-neutral-200/80 w-fit"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === "customer"}
              onClick={() => setActiveCategory("customer")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeCategory === "customer"
                  ? "bg-white text-neutral-900 shadow-2xs"
                  : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              Reviews &amp; Ratings ({reviews.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === "marketing"}
              onClick={() => setActiveCategory("marketing")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeCategory === "marketing"
                  ? "bg-white text-neutral-900 shadow-2xs"
                  : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              Marketing Reviews ({marketingReviews.length})
            </button>
          </div>

          {activeCategory === "marketing" ? (
            <MarketingReviewsSection
              marketingReviews={marketingReviews}
              draftSelectedKeys={draftSelectedKeys}
              onToggleHomepageSelect={(id) => handleToggleKey(`marketing:${id}`)}
              onCreateNew={() => {
                setEditingMarketingItem(null);
                setIsMarketingModalOpen(true);
              }}
              onEdit={(item) => {
                setEditingMarketingItem(item);
                setIsMarketingModalOpen(true);
              }}
              onQuickStatusChange={handleQuickMarketingStatus}
              onDelete={handleDeleteMarketingReview}
            />
          ) : (
            <CustomerReviewsModerationPanel
              draftSelectedKeys={draftSelectedKeys}
              onToggleHomepageSelect={(id) => handleToggleKey(`customer:${id}`)}
              onDataMutated={() => void fetchReviews()}
            />
          )}
        </>
      )}

      {/* Marketing Review Create / Edit Modal */}
      <MarketingReviewFormModal
        isOpen={isMarketingModalOpen}
        editingItem={editingMarketingItem}
        onClose={() => {
          setIsMarketingModalOpen(false);
          setEditingMarketingItem(null);
        }}
        onSaved={handleSavedMarketingReview}
      />

      {/* ====================================================================
          4. MODERATION CONFIRMATION MODAL
          ==================================================================== */}
      {reviewToModerate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="moderation-modal-title"
        >
          <div className="bg-surface rounded-2xl border border-neutral-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold bg-neutral-100 px-2 py-0.5 rounded border border-neutral-200">
                  {reviewToModerate.id}
                </span>
                <span className="text-xs text-neutral-500">
                  Review Moderation
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReviewToModerate(null)}
                aria-label="Close moderation modal"
                className="w-8 h-8 rounded-lg border border-neutral-200 flex items-center justify-center text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <XIcon size={16} />
              </button>
            </div>

            <div className="space-y-1">
              <h3
                id="moderation-modal-title"
                className="text-base font-bold text-neutral-900"
              >
                {targetStatus === "approved"
                  ? "Approve Review"
                  : targetStatus === "rejected"
                  ? "Reject Review"
                  : "Flag Review as Spam"}
              </h3>
              <p className="text-xs text-neutral-500">
                You are updating the status of this review for{" "}
                <span className="font-bold text-neutral-800">
                  {reviewToModerate.productName}
                </span>{" "}
                to{" "}
                <span className="font-bold uppercase text-neutral-900">
                  {targetStatus}
                </span>
                .
              </p>
            </div>

            {/* Operational Explanations */}
            {targetStatus === "approved" && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-start gap-2.5">
                <CheckCircleIcon size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Approving enables this review for public display when selected in the Homepage Showcase.
                </p>
              </div>
            )}

            {targetStatus === "rejected" && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 text-xs flex items-start gap-2.5">
                <BanIcon size={18} className="text-rose-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Rejecting this review will hide it from customer-facing channels while keeping the historical record in your admin log.
                </p>
              </div>
            )}

            {targetStatus === "flagged" && (
              <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-950 text-xs flex items-start gap-2.5">
                <ShieldAlertIcon size={18} className="text-purple-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Flagging marks this review for security and anti-spam verification before any potential publication.
                </p>
              </div>
            )}

            {/* Internal Admin Note */}
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor="moderation-reason-input"
                className="block text-xs font-semibold text-neutral-700"
              >
                Admin Moderation Note{" "}
                <span className="text-neutral-400 font-normal">(internal only)</span>
              </label>
              <textarea
                id="moderation-reason-input"
                rows={2}
                value={moderationNote}
                onChange={(e) => setModerationNote(e.target.value)}
                placeholder="Add internal notes about why this review was approved, rejected, or flagged..."
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => setReviewToModerate(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmModeration}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs ${
                  targetStatus === "approved"
                    ? "bg-primary hover:bg-[#91BC7A] text-neutral-900"
                    : targetStatus === "rejected"
                    ? "bg-rose-600 hover:bg-rose-700 text-white"
                    : "bg-purple-600 hover:bg-purple-700 text-white"
                }`}
              >
                Confirm {targetStatus.toUpperCase()}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          5. EDIT ADMIN NOTE MODAL
          ==================================================================== */}
      {reviewToEditNote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="note-modal-title"
        >
          <div className="bg-surface rounded-2xl border border-neutral-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <span className="font-bold text-sm text-neutral-900">
                Edit Admin Moderation Note
              </span>
              <button
                type="button"
                onClick={() => setReviewToEditNote(null)}
                aria-label="Close note modal"
                className="w-8 h-8 rounded-lg border border-neutral-200 flex items-center justify-center text-neutral-400 hover:text-neutral-700"
              >
                <XIcon size={16} />
              </button>
            </div>

            <div className="space-y-1">
              <h3 id="note-modal-title" className="text-xs font-bold text-neutral-700">
                Review: {reviewToEditNote.title}
              </h3>
              <p className="text-xs text-neutral-500">
                Internal remarks are visible only to the Dearr operations team.
              </p>
            </div>

            <textarea
              rows={4}
              value={adminNoteInput}
              onChange={(e) => setAdminNoteInput(e.target.value)}
              placeholder="e.g. Verified photo from WhatsApp inquiry; customer requested size recommendation..."
              className="w-full p-3 rounded-xl border border-neutral-200 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary resize-none"
            />

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => setReviewToEditNote(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSaveAdminNote}
                className="px-4 py-2 rounded-xl bg-primary hover:bg-[#91BC7A] text-neutral-900 text-xs font-bold cursor-pointer shadow-xs"
              >
                Save Note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
