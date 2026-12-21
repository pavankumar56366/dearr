"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AlertCircleIcon, CheckIcon, CloseIcon, TrashIcon } from "@/components/customer/Icons";
import { isUploadPath } from "@/lib/product-image";
import {
  formatBytesCompact,
  prepareReviewImageForUpload,
  type PreparedReviewUpload,
} from "@/lib/review-image-client";
import {
  RATING_FEEDBACK_LABELS,
  REVIEW_MAX_DESCRIPTION_LENGTH,
  REVIEW_MAX_IMAGES,
  REVIEW_MAX_TITLE_LENGTH,
  REVIEW_MIN_DESCRIPTION_LENGTH,
  findUnsafeReviewContentError,
  isPublishedReviewStatus,
  sanitizeReviewText,
  type CustomerOwnReview,
  type PublicReviewImage,
} from "@/lib/reviews";

export interface ReviewFormProductContext {
  id: string;
  slug: string;
  name: string;
  image?: string | null;
  variantLabel?: string | null;
}

interface ReviewFormModalProps {
  product: ReviewFormProductContext;
  existingReview?: CustomerOwnReview | null;
  onClose: () => void;
  onSaved: (review: CustomerOwnReview) => void;
}

/**
 * Accessible review submission / edit interface.
 * Desktop: centered modal dialog.
 * Mobile: smooth bottom sheet that scrolls safely above the virtual keyboard.
 */
export function ReviewFormModal({
  product,
  existingReview = null,
  onClose,
  onSaved,
}: ReviewFormModalProps) {
  const isEditing = Boolean(existingReview);
  const editingLiveReview = Boolean(
    existingReview && isPublishedReviewStatus(existingReview.status)
  );

  // Pre-fill from pendingEdit if customer previously edited a live review
  const initialRating = existingReview?.pendingEdit?.rating ?? existingReview?.rating ?? 0;
  const initialTitle = existingReview?.pendingEdit?.title ?? existingReview?.title ?? "";
  const initialDescription =
    existingReview?.pendingEdit?.description ?? existingReview?.description ?? "";

  const [rating, setRating] = useState<number>(initialRating);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [title, setTitle] = useState<string>(initialTitle);
  const [description, setDescription] = useState<string>(initialDescription);

  const [keptExistingImages, setKeptExistingImages] = useState<PublicReviewImage[]>(
    () => {
      if (!existingReview) return [];
      const removed = new Set(existingReview.pendingEdit?.removeImageIds || []);
      return existingReview.images.filter((img) => !removed.has(img.id));
    }
  );
  const [removedImageIds, setRemovedImageIds] = useState<string[]>(
    existingReview?.pendingEdit?.removeImageIds || []
  );
  const [newUploads, setNewUploads] = useState<PreparedReviewUpload[]>([]);
  const [isPreparingImages, setIsPreparingImages] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<{
    rating?: string;
    title?: string;
    description?: string;
    images?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedReview, setSavedReview] = useState<CustomerOwnReview | null>(null);

  const firstStarRef = useRef<HTMLButtonElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const descInputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submitLockRef = useRef(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const totalImagesCount = keptExistingImages.length + newUploads.length;
  const remainingSlots = Math.max(0, REVIEW_MAX_IMAGES - totalImagesCount);
  const displayedRating = hoverRating || rating;

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, []);

  useEffect(() => {
    return () => {
      newUploads.forEach((u) => URL.revokeObjectURL(u.previewUrl));
    };
    // Only revoke on unmount via ref? Actually revoke explicitly on remove + unmount cleanly:
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSubmitting, onClose]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setFieldErrors((prev) => ({ ...prev, images: undefined }));
    const files = Array.from(fileList);

    if (files.length > remainingSlots) {
      setFieldErrors((prev) => ({
        ...prev,
        images: `You can add ${remainingSlots} more photo${remainingSlots === 1 ? "" : "s"} (maximum ${REVIEW_MAX_IMAGES} per review).`,
      }));
      return;
    }

    setIsPreparingImages(true);
    try {
      const prepared: PreparedReviewUpload[] = [];
      for (const file of files) {
        const item = await prepareReviewImageForUpload(file);
        prepared.push(item);
      }
      setNewUploads((prev) => [...prev, ...prepared]);
    } catch (err) {
      setFieldErrors((prev) => ({
        ...prev,
        images: err instanceof Error ? err.message : "Could not process selected photo.",
      }));
    } finally {
      setIsPreparingImages(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveExistingImage = (imgId: string) => {
    setKeptExistingImages((prev) => prev.filter((img) => img.id !== imgId));
    setRemovedImageIds((prev) => (prev.includes(imgId) ? prev : [...prev, imgId]));
    setFieldErrors((prev) => ({ ...prev, images: undefined }));
  };

  const handleRemoveNewUpload = (uploadId: string) => {
    setNewUploads((prev) => {
      const found = prev.find((u) => u.id === uploadId);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((u) => u.id !== uploadId);
    });
    setFieldErrors((prev) => ({ ...prev, images: undefined }));
  };

  const validateForm = (): boolean => {
    const errors: typeof fieldErrors = {};
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      errors.rating = "Please select a star rating between 1 and 5.";
    }
    const cleanTitle = sanitizeReviewText(title);
    if (cleanTitle.length > REVIEW_MAX_TITLE_LENGTH) {
      errors.title = `Title must be ${REVIEW_MAX_TITLE_LENGTH} characters or fewer.`;
    } else {
      const titleSafetyError = findUnsafeReviewContentError(cleanTitle);
      if (titleSafetyError) errors.title = titleSafetyError;
    }
    const cleanDesc = sanitizeReviewText(description);
    if (cleanDesc.length < REVIEW_MIN_DESCRIPTION_LENGTH) {
      errors.description = `Please write at least ${REVIEW_MIN_DESCRIPTION_LENGTH} characters describing your experience.`;
    } else if (cleanDesc.length > REVIEW_MAX_DESCRIPTION_LENGTH) {
      errors.description = `Description must be ${REVIEW_MAX_DESCRIPTION_LENGTH} characters or fewer.`;
    } else {
      const descSafetyError = findUnsafeReviewContentError(cleanDesc);
      if (descSafetyError) errors.description = descSafetyError;
    }
    if (totalImagesCount > REVIEW_MAX_IMAGES) {
      errors.images = `Maximum ${REVIEW_MAX_IMAGES} images are allowed per review.`;
    }

    setFieldErrors(errors);
    if (errors.rating) {
      firstStarRef.current?.focus();
    } else if (errors.title) {
      titleInputRef.current?.focus();
    } else if (errors.description) {
      descInputRef.current?.focus();
    }
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting || isPreparingImages) return;

    setSubmitError(null);
    if (!validateForm()) return;

    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("rating", String(rating));
      formData.append("title", title.trim());
      formData.append("description", description.trim());
      if (isEditing && removedImageIds.length > 0) {
        formData.append("removeImageIds", JSON.stringify(removedImageIds));
      }
      for (const upload of newUploads) {
        formData.append("images", upload.mainFile);
        if (upload.thumbFile) {
          formData.append("thumbs", upload.thumbFile);
        }
      }

      const url = isEditing
        ? `/api/reviews/${encodeURIComponent(existingReview!.id)}`
        : `/api/products/${encodeURIComponent(product.slug || product.id)}/reviews`;
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        body: formData,
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok || !data?.review) {
        if (data?.fieldErrors) {
          setFieldErrors({
            rating: data.fieldErrors.rating?.[0],
            title: data.fieldErrors.title?.[0],
            description: data.fieldErrors.description?.[0],
          });
        }
        setSubmitError(
          data?.error || "Could not save your review right now. Your text is preserved — please try again."
        );
        return;
      }

      const saved = data.review as CustomerOwnReview;
      setSavedReview(saved);
      onSaved(saved);
    } catch {
      setSubmitError(
        "Network error while submitting your review. Your text is still here — please try again."
      );
    } finally {
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-modal-title"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-neutral-900/55 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-xl bg-surface rounded-t-3xl sm:rounded-2xl border border-neutral-200 shadow-modal flex flex-col max-h-[92dvh] sm:max-h-[88dvh] overflow-hidden animate-slide-up sm:animate-in sm:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab bar */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-neutral-300" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 sm:py-4 border-b border-neutral-100 shrink-0">
          <h2 id="review-modal-title" className="text-base sm:text-lg font-bold text-neutral-900">
            {savedReview
              ? "Review Submitted"
              : isEditing
              ? "Edit Your Review"
              : "Write a Review"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close review form"
            className="w-9 h-9 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 cursor-pointer disabled:opacity-50"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        {/* Success View */}
        {savedReview ? (
          <div className="p-6 sm:p-8 text-center space-y-4 overflow-y-auto">
            <div className="w-14 h-14 mx-auto rounded-full bg-primary/20 text-success flex items-center justify-center">
              <CheckIcon size={28} />
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-[11px] font-bold text-success">
              <span>Verified Purchase</span>
              <span aria-hidden="true">·</span>
              <span>{savedReview.hasPendingEdit ? "Update Pending Approval" : "Sent for Approval"}</span>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-neutral-900">
                Thank you for shopping with Dearr!
              </h3>
              <p className="text-xs sm:text-sm text-neutral-600 max-w-md mx-auto leading-relaxed">
                {savedReview.hasPendingEdit
                  ? `We appreciate you updating your review of ${product.name}. Your previously published review stays visible while our team approves the changes.`
                  : `We truly appreciate your review of ${product.name}. Your feedback helps fellow shoppers and will appear on the product page once approved by our team.`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="btn-base btn-primary w-full sm:w-auto sm:min-w-[160px] text-sm"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 min-h-0">
            <div className="p-5 space-y-5 overflow-y-auto flex-1 min-h-0">
              {/* Product Context Header */}
              <div className="flex items-center gap-3.5 p-3 rounded-xl bg-canvas border border-neutral-200/80">
                <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-neutral-100 shrink-0 border border-neutral-200">
                  <Image
                    src={product.image || "/product-samples/1.jpeg"}
                    alt={product.name}
                    fill
                    unoptimized={isUploadPath(product.image || "")}
                    sizes="56px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-neutral-900 line-clamp-2">
                    {product.name}
                  </p>
                  {(product.variantLabel || existingReview?.variantLabel) && (
                    <p className="text-xs text-neutral-500 mt-0.5 truncate">
                      Purchased: {product.variantLabel || existingReview?.variantLabel}
                    </p>
                  )}
                </div>
              </div>

              {editingLiveReview && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  Your previously published review stays visible while our team reviews this update.
                </div>
              )}

              {existingReview?.status === "rejected" && existingReview.moderationReason && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-error">
                  <strong className="block mb-0.5">Moderation feedback:</strong>
                  <span>{existingReview.moderationReason}</span>
                </div>
              )}

              {/* Interactive Star Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Your Rating <span className="text-error">*</span>
                </label>
                <div
                  role="radiogroup"
                  aria-label="Choose star rating"
                  aria-invalid={Boolean(fieldErrors.rating)}
                  aria-describedby={fieldErrors.rating ? "review-rating-error" : undefined}
                  className="flex items-center gap-2 flex-wrap"
                  onMouseLeave={() => setHoverRating(0)}
                >
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = star <= displayedRating;
                    return (
                      <button
                        key={star}
                        ref={star === 1 ? firstStarRef : undefined}
                        type="button"
                        role="radio"
                        aria-checked={rating === star}
                        aria-label={`${star} star${star === 1 ? "" : "s"} — ${RATING_FEEDBACK_LABELS[star]}`}
                        onMouseEnter={() => setHoverRating(star)}
                        onClick={() => {
                          setRating(star);
                          setFieldErrors((prev) => ({ ...prev, rating: undefined }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                            e.preventDefault();
                            setRating((prev) => Math.min(5, (prev || 0) + 1));
                          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                            e.preventDefault();
                            setRating((prev) => Math.max(1, (prev || 2) - 1));
                          }
                        }}
                        className="w-11 h-11 rounded-xl border flex items-center justify-center transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
                        style={{
                          background: active ? "rgba(255, 203, 86, 0.16)" : "var(--color-surface)",
                          borderColor: active ? "#E09A00" : "var(--color-neutral-300)",
                        }}
                      >
                        <svg
                          width="24"
                          height="24"
                          viewBox="0 0 24 24"
                          fill={active ? "#E09A00" : "#E5E4DE"}
                          stroke={active ? "#B87800" : "#C9C8C0"}
                          strokeWidth="0.9"
                          aria-hidden="true"
                        >
                          <path d="M12 2.25l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.15l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.25z" />
                        </svg>
                      </button>
                    );
                  })}

                  <span
                    className="ml-1 text-sm font-bold min-w-[84px]"
                    style={{ color: displayedRating > 0 ? "#8A5B00" : "var(--color-neutral-500)" }}
                  >
                    {displayedRating > 0 ? RATING_FEEDBACK_LABELS[displayedRating] : "Tap to rate"}
                  </span>
                </div>
                {fieldErrors.rating && (
                  <p id="review-rating-error" className="text-xs text-error font-medium">
                    {fieldErrors.rating}
                  </p>
                )}
              </div>

              {/* Title (Optional) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="review-title-input" className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                    Review Title <span className="font-normal normal-case text-neutral-500">(optional)</span>
                  </label>
                  <span className="text-[11px] text-neutral-500 tabular-nums">
                    {title.length} / {REVIEW_MAX_TITLE_LENGTH}
                  </span>
                </div>
                <input
                  ref={titleInputRef}
                  id="review-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (fieldErrors.title) setFieldErrors((p) => ({ ...p, title: undefined }));
                  }}
                  maxLength={REVIEW_MAX_TITLE_LENGTH}
                  aria-invalid={Boolean(fieldErrors.title)}
                  aria-describedby={fieldErrors.title ? "review-title-error" : undefined}
                  placeholder="Summarize what stood out most"
                  className="input-base text-sm"
                />
                {fieldErrors.title && (
                  <p id="review-title-error" className="text-xs text-error font-medium">
                    {fieldErrors.title}
                  </p>
                )}
              </div>

              {/* Description (Required) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="review-desc-input" className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                    Your Review <span className="text-error">*</span>
                  </label>
                  <span
                    className={`text-[11px] tabular-nums ${
                      description.trim().length > 0 && description.trim().length < REVIEW_MIN_DESCRIPTION_LENGTH
                        ? "text-error font-semibold"
                        : "text-neutral-500"
                    }`}
                  >
                    {description.length} / {REVIEW_MAX_DESCRIPTION_LENGTH}
                  </span>
                </div>
                <textarea
                  ref={descInputRef}
                  id="review-desc-input"
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (fieldErrors.description) {
                      setFieldErrors((p) => ({ ...p, description: undefined }));
                    }
                  }}
                  maxLength={REVIEW_MAX_DESCRIPTION_LENGTH}
                  rows={4}
                  required
                  aria-invalid={Boolean(fieldErrors.description)}
                  aria-describedby={fieldErrors.description ? "review-desc-error" : "review-desc-hint"}
                  placeholder="Tell fellow shoppers about the print finish, durability, personalization, and packaging…"
                  className={`input-base h-auto min-h-[112px] py-3 text-sm resize-y ${
                    fieldErrors.description ? "input-error" : ""
                  }`}
                />
                {fieldErrors.description ? (
                  <p id="review-desc-error" className="text-xs text-error font-medium">
                    {fieldErrors.description}
                  </p>
                ) : (
                  <p id="review-desc-hint" className="text-[11px] text-neutral-500">
                    Minimum {REVIEW_MIN_DESCRIPTION_LENGTH} characters. Please do not share personal phone numbers or addresses.
                  </p>
                )}
              </div>

              {/* Photo Uploads */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                    Add Photos <span className="font-normal normal-case text-neutral-500">(optional, up to {REVIEW_MAX_IMAGES})</span>
                  </label>
                  <span className="text-[11px] text-neutral-500 tabular-nums">
                    {totalImagesCount} / {REVIEW_MAX_IMAGES}
                  </span>
                </div>

                {/* Previews Grid */}
                {(keptExistingImages.length > 0 || newUploads.length > 0) && (
                  <div className="grid grid-cols-5 gap-2">
                    {keptExistingImages.map((img) => (
                      <div
                        key={img.id}
                        className="relative aspect-square rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.thumbUrl}
                          alt={img.altText}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveExistingImage(img.id)}
                          aria-label="Remove uploaded photo"
                          className="absolute top-1 right-1 w-6 h-6 rounded-full bg-neutral-900/80 text-white flex items-center justify-center hover:bg-error transition-colors cursor-pointer"
                        >
                          <TrashIcon size={12} />
                        </button>
                      </div>
                    ))}
                    {newUploads.map((upload) => (
                      <div
                        key={upload.id}
                        className="relative aspect-square rounded-xl overflow-hidden border border-primary/60 bg-neutral-100"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={upload.previewUrl}
                          alt={`Preview of ${upload.originalName}`}
                          className="w-full h-full object-cover"
                        />
                        <span
                          className="absolute bottom-0 inset-x-0 bg-neutral-900/75 text-white text-[9px] font-medium px-1 py-0.5 text-center truncate"
                          title={`Original ${formatBytesCompact(upload.originalSizeBytes)} compressed to ${formatBytesCompact(upload.compressedSizeBytes)}`}
                        >
                          {formatBytesCompact(upload.compressedSizeBytes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveNewUpload(upload.id)}
                          aria-label={`Remove ${upload.originalName}`}
                          className="absolute top-1 right-1 w-6 h-6 rounded-full bg-neutral-900/80 text-white flex items-center justify-center hover:bg-error transition-colors cursor-pointer"
                        >
                          <TrashIcon size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {remainingSlots > 0 && (
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={isPreparingImages || isSubmitting}
                      onChange={(e) => handleFilesSelected(e.target.files)}
                      className="sr-only"
                      id="review-photo-upload-input"
                    />
                    <label
                      htmlFor="review-photo-upload-input"
                      className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-neutral-300 bg-canvas hover:border-primary hover:bg-primary/5 px-4 py-4 text-center cursor-pointer transition-colors"
                    >
                      <span className="text-xs font-bold text-neutral-800">
                        {isPreparingImages ? "Optimizing photos…" : "Tap to upload photos"}
                      </span>
                      <span className="text-[11px] text-neutral-500">
                        JPEG, PNG, or WebP · Max 5 MB each · Auto-compressed &amp; location metadata removed
                      </span>
                    </label>
                  </div>
                )}

                {fieldErrors.images && (
                  <p className="text-xs text-error font-medium">{fieldErrors.images}</p>
                )}
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-medium text-error"
                >
                  <AlertCircleIcon size={16} className="shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-3.5 border-t border-neutral-100 bg-surface flex items-center gap-3 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="btn-base btn-secondary flex-1 sm:flex-none sm:min-w-[110px] text-sm h-11"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || isPreparingImages}
                className="btn-base btn-primary flex-1 text-sm h-11"
              >
                {isSubmitting
                  ? "Submitting…"
                  : isEditing
                  ? "Save Changes"
                  : "Submit Review"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
