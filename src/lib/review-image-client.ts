"use client";

import {
  REVIEW_ALLOWED_MIME_TYPES,
  REVIEW_MAX_IMAGE_SIZE_BYTES,
} from "@/lib/reviews";

export interface PreparedReviewUpload {
  id: string;
  originalName: string;
  previewUrl: string;
  mainFile: File;
  thumbFile: File | null;
  originalSizeBytes: number;
  compressedSizeBytes: number;
}

const MAX_MAIN_DIM = 1280;
const MAX_THUMB_DIM = 320;
const TARGET_COMPRESSED_BYTES = 450 * 1024; // ~450 KB target for fast storefront loading
const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const DANGEROUS_DOUBLE_EXT_REGEX = /\.(?:php|phtml|js|mjs|cjs|ts|svg|html|htm|xml|sh|exe|bat|cmd|dll|py)\./i;

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(
        new Error(
          "Could not decode this image. Please choose a valid JPEG, PNG, or WebP photo."
        )
      );
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function renderCompressedBlob(
  img: HTMLImageElement,
  maxDim: number,
  preferredMime: "image/webp" | "image/jpeg",
  qualitySteps: number[]
): Promise<{ blob: Blob; mimeType: "image/webp" | "image/jpeg"; ext: string } | null> {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) return null;

  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  let actualMime: "image/webp" | "image/jpeg" = preferredMime;
  let chosen: Blob | null = null;

  for (const quality of qualitySteps) {
    if (actualMime === "image/jpeg") {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, outW, outH);
    } else {
      ctx.clearRect(0, 0, outW, outH);
    }
    ctx.drawImage(img, 0, 0, outW, outH);

    let blob = await canvasToBlob(canvas, actualMime, quality);
    if (!blob || (actualMime === "image/webp" && blob.type !== "image/webp")) {
      actualMime = "image/jpeg";
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, 0, 0, outW, outH);
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
    }
    if (!blob) continue;

    chosen = blob;
    if (blob.size <= TARGET_COMPRESSED_BYTES) {
      break;
    }
  }

  if (!chosen) return null;
  return {
    blob: chosen,
    mimeType: actualMime,
    ext: actualMime === "image/webp" ? ".webp" : ".jpg",
  };
}

/**
 * Validates, decodes, resizes, and progressively compresses a customer-selected
 * review photo to WebP (with JPEG fallback) using HTML5 Canvas.
 *
 * - Rejects corrupted, non-image, oversized, or double-extension files before upload.
 * - Re-encoding through Canvas strips EXIF/GPS/embedded metadata and trailing polyglot bytes.
 * - Produces a compact main image (max 1280px, ~450 KB target) and 320px thumbnail.
 * - The server independently re-validates everything so client checks are never trusted alone.
 */
export async function prepareReviewImageForUpload(file: File): Promise<PreparedReviewUpload> {
  const normalizedType = (file.type || "").toLowerCase().trim();
  const effectiveType = normalizedType === "image/jpg" ? "image/jpeg" : normalizedType;
  if (!REVIEW_ALLOWED_MIME_TYPES.includes(effectiveType as (typeof REVIEW_ALLOWED_MIME_TYPES)[number])) {
    throw new Error("Only JPEG, PNG, and WebP images are supported.");
  }

  const cleanName = file.name.trim();
  if (DANGEROUS_DOUBLE_EXT_REGEX.test(cleanName)) {
    throw new Error("Invalid image filename. Please rename your photo and try again.");
  }
  const ext = getFileExtension(cleanName);
  if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error("Unsupported file extension. Only .jpg, .jpeg, .png, and .webp are allowed.");
  }

  if (file.size === 0) {
    throw new Error("The selected image file is empty.");
  }

  if (file.size > REVIEW_MAX_IMAGE_SIZE_BYTES) {
    throw new Error("Each image must be 5 MB or smaller.");
  }

  const baseName =
    cleanName
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]/g, "-")
      .slice(0, 60) || "review-photo";

  // Fail closed if the browser cannot decode the image — never silently upload corrupt/spoofed files.
  const img = await loadImageElement(file);

  const renderedMain = await renderCompressedBlob(img, MAX_MAIN_DIM, "image/webp", [
    0.78,
    0.68,
    0.58,
  ]);
  if (!renderedMain || renderedMain.blob.size === 0) {
    throw new Error("Could not compress this image. Please try another photo.");
  }
  if (renderedMain.blob.size > REVIEW_MAX_IMAGE_SIZE_BYTES) {
    throw new Error("Compressed image is still larger than 5 MB. Please choose a smaller photo.");
  }

  // Keep compressed WebP/JPEG whenever it shrinks or matches the original file;
  // always keep re-encoded output so metadata & polyglot bytes are stripped.
  const mainFile = new File([renderedMain.blob], `${baseName}${renderedMain.ext}`, {
    type: renderedMain.mimeType,
  });

  let thumbFile: File | null = null;
  const renderedThumb = await renderCompressedBlob(img, MAX_THUMB_DIM, "image/webp", [0.72, 0.62]);
  if (renderedThumb && renderedThumb.blob.size > 0 && renderedThumb.blob.size <= REVIEW_MAX_IMAGE_SIZE_BYTES) {
    thumbFile = new File([renderedThumb.blob], `${baseName}-thumb${renderedThumb.ext}`, {
      type: renderedThumb.mimeType,
    });
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    originalName: file.name,
    previewUrl: URL.createObjectURL(mainFile),
    mainFile,
    thumbFile,
    originalSizeBytes: file.size,
    compressedSizeBytes: mainFile.size,
  };
}
