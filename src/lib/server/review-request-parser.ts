import "server-only";
import crypto from "node:crypto";
import { REVIEW_MAX_IMAGE_SIZE_BYTES, REVIEW_MAX_IMAGES } from "@/lib/reviews";
import {
  ReviewImageError,
  validateAndSanitizeReviewImage,
} from "./review-image-sanitizer";
import type { UploadedReviewImagePair } from "./customer-reviews";

// Upper bound for multipart body size (5 images × 5 MB + thumbnails + form overhead)
const MAX_MULTIPART_CONTENT_LENGTH = REVIEW_MAX_IMAGES * REVIEW_MAX_IMAGE_SIZE_BYTES + 4 * 1024 * 1024;

export class ReviewRequestParseError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ReviewRequestParseError";
    this.statusCode = statusCode;
  }
}

export interface ParsedReviewPayload {
  rawFields: Record<string, unknown>;
  images: UploadedReviewImagePair[];
}

/**
 * Parses either multipart/form-data (with optional image & thumbnail uploads)
 * or JSON payloads for customer review create/update endpoints.
 */
export async function parseReviewRequestPayload(
  request: Request
): Promise<ParsedReviewPayload> {
  const contentType = (request.headers.get("content-type") || "").toLowerCase();

  if (contentType.includes("multipart/form-data")) {
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_CONTENT_LENGTH) {
        throw new ReviewRequestParseError(
          "Total upload size is too large. Please upload up to 5 photos (5 MB max each).",
          413
        );
      }
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ReviewRequestParseError("Invalid multipart form submission.", 400);
    }

    const rawFields: Record<string, unknown> = {};
    const ratingVal = formData.get("rating");
    if (ratingVal !== null && ratingVal !== "") rawFields.rating = String(ratingVal);

    const titleVal = formData.get("title");
    if (titleVal !== null) rawFields.title = String(titleVal);

    const descVal = formData.get("description") ?? formData.get("comment");
    if (descVal !== null) rawFields.description = String(descVal);

    const removeIdsRaw = formData.get("removeImageIds");
    if (removeIdsRaw !== null && String(removeIdsRaw).trim()) {
      try {
        const parsed = JSON.parse(String(removeIdsRaw));
        if (Array.isArray(parsed)) {
          rawFields.removeImageIds = parsed;
        } else {
          throw new Error("not array");
        }
      } catch {
        throw new ReviewRequestParseError("Invalid removeImageIds field.", 400);
      }
    }

    const imageEntries = formData
      .getAll("images")
      .filter((entry): entry is File => typeof entry !== "string" && entry.size > 0);
    const singleImage = formData.get("image");
    if (singleImage && typeof singleImage !== "string" && singleImage.size > 0) {
      imageEntries.push(singleImage);
    }

    if (imageEntries.length > REVIEW_MAX_IMAGES) {
      throw new ReviewRequestParseError(
        `Maximum ${REVIEW_MAX_IMAGES} images are allowed per review.`,
        400
      );
    }

    const thumbEntries = formData
      .getAll("thumbs")
      .filter((entry): entry is File => typeof entry !== "string" && entry.size > 0);

    const images: UploadedReviewImagePair[] = [];
    const seenHashes = new Set<string>();
    for (let i = 0; i < imageEntries.length; i++) {
      const file = imageEntries[i];
      if (file.size > REVIEW_MAX_IMAGE_SIZE_BYTES) {
        throw new ReviewRequestParseError(
          "Each image must be 5 MB or smaller.",
          400
        );
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const contentHash = crypto.createHash("sha256").update(buffer).digest("hex");
      if (seenHashes.has(contentHash)) {
        continue; // Skip duplicate uploads of the exact same photo
      }
      seenHashes.add(contentHash);
      let main;
      try {
        main = validateAndSanitizeReviewImage(buffer, file.name, file.type);
      } catch (err) {
        if (err instanceof ReviewImageError) {
          throw new ReviewRequestParseError(err.message, err.statusCode);
        }
        throw err;
      }

      let thumb = null;
      const candidateThumb = thumbEntries[i];
      if (candidateThumb && candidateThumb.size <= REVIEW_MAX_IMAGE_SIZE_BYTES) {
        try {
          const thumbBuf = Buffer.from(await candidateThumb.arrayBuffer());
          thumb = validateAndSanitizeReviewImage(
            thumbBuf,
            candidateThumb.name,
            candidateThumb.type
          );
        } catch {
          // Optional client thumbnail invalid -> fall back to sanitized main image
          thumb = null;
        }
      }

      images.push({ main, thumb, altText: null });
    }

    return { rawFields, images };
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ReviewRequestParseError("Invalid JSON request body.", 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ReviewRequestParseError("Request body must be a JSON object.", 400);
  }

  return { rawFields: body as Record<string, unknown>, images: [] };
}
