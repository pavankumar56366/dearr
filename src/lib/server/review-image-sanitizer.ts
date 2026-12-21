import "server-only";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { detectImageSignature, type AllowedMimeType } from "./product-storage";
import {
  REVIEW_ALLOWED_MIME_TYPES,
  REVIEW_MAX_IMAGE_DIMENSION,
  REVIEW_MAX_IMAGE_PIXELS,
  REVIEW_MAX_IMAGE_SIZE_BYTES,
} from "@/lib/reviews";

export class ReviewImageError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ReviewImageError";
    this.statusCode = statusCode;
  }
}

export interface ParsedImageDimensions {
  width: number;
  height: number;
}

export interface SanitizedReviewImage {
  buffer: Buffer;
  mimeType: AllowedMimeType;
  extension: string;
  width: number;
  height: number;
  sizeBytes: number;
}

const SAFE_STORAGE_KEY_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:-thumb)?\.(jpg|png|webp)$/i;
const DANGEROUS_EXTENSIONS = new Set([
  ".svg",
  ".svgz",
  ".html",
  ".htm",
  ".xhtml",
  ".xml",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".php",
  ".sh",
  ".exe",
  ".bat",
  ".cmd",
  ".dll",
  ".so",
  ".wasm",
  ".pdf",
  ".gif",
  ".bmp",
  ".ico",
]);

/**
 * Resolves the persistent private upload directory OUTSIDE public/.
 * Prevents unapproved/pending/rejected review images from being served publicly.
 */
export function getReviewUploadDir(): string {
  const configured = process.env.REVIEWS_UPLOAD_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  const hostingerPrivateDir = "/home/u209580425/domains/dearr.in/private_uploads/reviews";
  if (fs.existsSync("/home/u209580425/domains/dearr.in")) {
    return hostingerPrivateDir;
  }
  return path.resolve(process.cwd(), "private_uploads", "reviews");
}

function assertSafeStorageKey(key: string): string {
  if (!key || typeof key !== "string") {
    throw new ReviewImageError("Invalid image storage key", 400);
  }
  const trimmed = key.trim();
  if (
    trimmed.includes("\0") ||
    trimmed.includes("..") ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    !SAFE_STORAGE_KEY_REGEX.test(trimmed)
  ) {
    throw new ReviewImageError("Invalid image storage key format", 400);
  }
  return trimmed;
}

function resolveSafeReviewImagePath(key: string): string {
  const cleanKey = assertSafeStorageKey(key);
  const uploadDir = getReviewUploadDir();
  const resolved = path.resolve(uploadDir, cleanKey);
  if (!resolved.startsWith(uploadDir + path.sep)) {
    throw new ReviewImageError("Access denied: path outside review upload directory", 400);
  }
  return resolved;
}

function parsePngDimensions(buffer: Buffer): ParsedImageDimensions | null {
  // PNG signature (8) + length (4) + 'IHDR' (4) + width (4) + height (4) = 24 bytes
  if (buffer.length < 24) return null;
  const chunkType = buffer.toString("ascii", 12, 16);
  if (chunkType !== "IHDR") return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  return { width, height };
}

function parseJpegDimensions(buffer: Buffer): ParsedImageDimensions | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset++;
    }
    if (offset >= buffer.length) break;
    const marker = buffer[offset];
    offset++;

    // Standalone markers without length
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (marker === 0xda) {
      // Start of Scan — headers are complete
      break;
    }
    if (offset + 2 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) break;

    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && segmentLength >= 7) {
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      return { width, height };
    }
    offset += segmentLength;
  }
  return null;
}

function parseWebpDimensions(buffer: Buffer): ParsedImageDimensions | null {
  if (buffer.length < 30) return null;
  if (
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return null;
  }

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkType = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const dataOffset = offset + 8;

    if (chunkType === "VP8X" && chunkSize >= 10 && dataOffset + 10 <= buffer.length) {
      const width = 1 + buffer.readUIntLE(dataOffset + 4, 3);
      const height = 1 + buffer.readUIntLE(dataOffset + 7, 3);
      return { width, height };
    }

    if (chunkType === "VP8 " && chunkSize >= 10 && dataOffset + 10 <= buffer.length) {
      // Keyframe tag starts at dataOffset + 3: 9D 01 2A
      if (
        buffer[dataOffset + 3] === 0x9d &&
        buffer[dataOffset + 4] === 0x01 &&
        buffer[dataOffset + 5] === 0x2a
      ) {
        const width = buffer.readUInt16LE(dataOffset + 6) & 0x3fff;
        const height = buffer.readUInt16LE(dataOffset + 8) & 0x3fff;
        return { width, height };
      }
      return null;
    }

    if (chunkType === "VP8L" && chunkSize >= 5 && dataOffset + 5 <= buffer.length) {
      if (buffer[dataOffset] !== 0x2f) return null;
      const b0 = buffer[dataOffset + 1];
      const b1 = buffer[dataOffset + 2];
      const b2 = buffer[dataOffset + 3];
      const b3 = buffer[dataOffset + 4];
      const width = 1 + (((b1 & 0x3f) << 8) | b0);
      const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      return { width, height };
    }

    offset = dataOffset + chunkSize + (chunkSize % 2);
  }
  return null;
}

export function extractImageDimensions(
  buffer: Buffer,
  mimeType: AllowedMimeType
): ParsedImageDimensions | null {
  switch (mimeType) {
    case "image/png":
      return parsePngDimensions(buffer);
    case "image/jpeg":
      return parseJpegDimensions(buffer);
    case "image/webp":
      return parseWebpDimensions(buffer);
    default:
      return null;
  }
}

/**
 * Strips EXIF, GPS, XMP, IPTC, Photoshop, and comment segments from JPEG buffers.
 * Preserves APP0 (JFIF), APP2 (ICC color profile), and APP14 (Adobe color transform).
 */
export function stripJpegMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return buffer;
  }

  const chunks: Buffer[] = [buffer.subarray(0, 2)]; // SOI
  let offset = 2;

  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) {
      // Unexpected byte before SOS; append remainder verbatim
      chunks.push(buffer.subarray(offset));
      break;
    }

    const markerStart = offset;
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset++;
    }
    if (offset >= buffer.length) break;
    const marker = buffer[offset];
    offset++;

    // Start of Scan: copy remaining entropy-coded image stream unchanged
    if (marker === 0xda) {
      chunks.push(buffer.subarray(markerStart));
      break;
    }

    // Standalone markers without length
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(buffer.subarray(markerStart, offset));
      if (marker === 0xd9) break;
      continue;
    }

    if (offset + 2 > buffer.length) {
      chunks.push(buffer.subarray(markerStart));
      break;
    }

    const segmentLength = buffer.readUInt16BE(offset);
    const segmentEnd = offset + segmentLength;
    if (segmentLength < 2 || segmentEnd > buffer.length) {
      throw new ReviewImageError("Malformed JPEG segment detected.", 400);
    }

    // Strip APP1 (EXIF/GPS/XMP), APP3..APP13 (IPTC/Photoshop/etc.), APP15, and COM (0xFE)
    const shouldStrip =
      marker === 0xe1 ||
      (marker >= 0xe3 && marker <= 0xed) ||
      marker === 0xef ||
      marker === 0xfe;

    if (!shouldStrip) {
      chunks.push(buffer.subarray(markerStart, segmentEnd));
    }
    offset = segmentEnd;
  }

  return Buffer.concat(chunks);
}

/**
 * Strips EXIF, text, timestamp, and metadata chunks from PNG buffers
 * while preserving image rendering and color-profile chunks intact.
 */
export function stripPngMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 8) return buffer;
  const STRIP_TYPES = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME", "pHYs"]);
  const chunks: Buffer[] = [buffer.subarray(0, 8)]; // PNG signature

  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > buffer.length) {
      throw new ReviewImageError("Malformed PNG chunk detected.", 400);
    }

    if (!STRIP_TYPES.has(type)) {
      chunks.push(buffer.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
    if (type === "IEND") break;
  }

  return Buffer.concat(chunks);
}

/**
 * Strips EXIF and XMP metadata chunks from WebP RIFF containers, clears the
 * corresponding VP8X feature flags, and recomputes the RIFF payload size.
 */
export function stripWebpMetadata(buffer: Buffer): Buffer {
  if (
    buffer.length < 12 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return buffer;
  }

  const STRIP_TYPES = new Set(["EXIF", "XMP "]);
  const keptChunks: Buffer[] = [];
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const type = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const paddedSize = size + (size % 2);
    const chunkEnd = offset + 8 + paddedSize;
    if (offset + 8 + size > buffer.length) {
      throw new ReviewImageError("Malformed WebP chunk detected.", 400);
    }

    if (!STRIP_TYPES.has(type)) {
      const slice = Buffer.from(buffer.subarray(offset, Math.min(chunkEnd, buffer.length)));
      if (type === "VP8X" && slice.length >= 9) {
        // Clear bit 3 (0x08 EXIF metadata) and bit 2 (0x04 XMP metadata)
        slice[8] = slice[8] & ~(0x08 | 0x04);
      }
      if (slice.length % 2 === 1) {
        keptChunks.push(slice, Buffer.from([0x00]));
      } else {
        keptChunks.push(slice);
      }
    }
    offset = chunkEnd;
  }

  const body = Buffer.concat(keptChunks);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(4 + body.length, 4);
  header.write("WEBP", 8, "ascii");
  return Buffer.concat([header, body]);
}

const DANGEROUS_DOUBLE_EXT_REGEX =
  /\.(?:php|phtml|js|mjs|cjs|ts|svg|svgz|html|htm|xhtml|xml|sh|exe|bat|cmd|dll|so|wasm|py)\./i;

// Executable / markup payload markers rejected if smuggled past image EOF
const POLYGLOT_MARKER_REGEX = /<\s*(?:script|\?php|svg|html|!doctype\s+html)\b/i;

/**
 * Strips any trailing bytes appended after a PNG IEND chunk or JPEG EOI marker,
 * and rejects buffers carrying active script/PHP/SVG/HTML polyglot payloads past EOF.
 */
function stripTrailingPolyglotData(buffer: Buffer, mimeType: AllowedMimeType): Buffer {
  if (mimeType === "image/png") {
    let offset = 8;
    while (offset + 12 <= buffer.length) {
      const length = buffer.readUInt32BE(offset);
      const type = buffer.toString("ascii", offset + 4, offset + 8);
      const end = offset + 12 + length;
      if (end > buffer.length) break;
      if (type === "IEND") {
        if (end < buffer.length) {
          const tail = buffer.subarray(end, Math.min(buffer.length, end + 4096)).toString("utf8");
          if (POLYGLOT_MARKER_REGEX.test(tail)) {
            throw new ReviewImageError(
              "Suspicious embedded content detected in image file.",
              400
            );
          }
          return buffer.subarray(0, end);
        }
        return buffer;
      }
      offset = end;
    }
    return buffer;
  }

  if (mimeType === "image/jpeg") {
    // Check last EOI marker (FF D9) for trailing markup/script polyglot smuggling
    const lastEoi = buffer.lastIndexOf(Buffer.from([0xff, 0xd9]));
    if (lastEoi > 2 && lastEoi + 2 < buffer.length) {
      const tail = buffer.subarray(lastEoi + 2, Math.min(buffer.length, lastEoi + 4098)).toString("utf8");
      if (POLYGLOT_MARKER_REGEX.test(tail)) {
        throw new ReviewImageError(
          "Suspicious embedded content detected in image file.",
          400
        );
      }
      return buffer.subarray(0, lastEoi + 2);
    }
  }

  return buffer;
}

export function stripImageMetadata(buffer: Buffer, mimeType: AllowedMimeType): Buffer {
  const truncated = stripTrailingPolyglotData(buffer, mimeType);
  switch (mimeType) {
    case "image/jpeg":
      return stripJpegMetadata(truncated);
    case "image/png":
      return stripPngMetadata(truncated);
    case "image/webp":
      return stripWebpMetadata(truncated);
    default:
      return truncated;
  }
}

/**
 * Fully validates and sanitizes a customer-uploaded review image buffer.
 * Enforces:
 *   - non-empty, <= 5 MB
 *   - rejects SVG, HTML, scripts, executables, and disallowed extensions
 *   - real magic-byte signature verification (JPEG / PNG / WebP)
 *   - declared MIME matches detected magic-byte MIME
 *   - valid width/height within safe bounds & pixel cap (anti decompression bomb)
 *   - strips EXIF / GPS / XMP / IPTC / comment metadata
 */
export function validateAndSanitizeReviewImage(
  buffer: Buffer,
  originalFilename?: string,
  declaredMimeType?: string
): SanitizedReviewImage {
  if (!buffer || buffer.length === 0) {
    throw new ReviewImageError("Empty image file provided.", 400);
  }

  if (buffer.length > REVIEW_MAX_IMAGE_SIZE_BYTES) {
    throw new ReviewImageError(
      `Each image must be 5 MB or smaller (received ${(buffer.length / (1024 * 1024)).toFixed(2)} MB).`,
      400
    );
  }

  // Explicitly block dangerous extensions & double-extension tricks like .svg.png or .php.jpg
  if (originalFilename) {
    const baseName = path.basename(originalFilename).toLowerCase();
    if (DANGEROUS_DOUBLE_EXT_REGEX.test(baseName)) {
      throw new ReviewImageError(
        "Suspicious filename detected. Only plain JPEG, PNG, and WebP images are allowed.",
        400
      );
    }
    const ext = path.extname(baseName);
    if (ext && DANGEROUS_EXTENSIONS.has(ext)) {
      throw new ReviewImageError(
        `Unsupported file type '${ext}'. Only JPEG, PNG, and WebP images are allowed.`,
        400
      );
    }
    if (ext && ![".jpg", ".jpeg", ".png", ".webp"].includes(ext)) {
      throw new ReviewImageError(
        `Unsupported file extension '${ext}'. Allowed: .jpg, .jpeg, .png, .webp.`,
        400
      );
    }
  }

  // Quick text-based rejection for SVG / HTML / script payloads disguised as images
  const headText = buffer.subarray(0, Math.min(256, buffer.length)).toString("utf8").trimStart().toLowerCase();
  if (
    headText.startsWith("<svg") ||
    headText.startsWith("<?xml") ||
    headText.startsWith("<!doctype html") ||
    headText.startsWith("<html") ||
    headText.startsWith("<script")
  ) {
    throw new ReviewImageError("SVG and markup files are not allowed for review images.", 400);
  }

  const detected = detectImageSignature(buffer);
  if (!detected || !REVIEW_ALLOWED_MIME_TYPES.includes(detected.mimeType)) {
    throw new ReviewImageError(
      "Invalid image content. Supported formats: JPEG, PNG, and WebP.",
      400
    );
  }

  if (declaredMimeType) {
    const normalizedDeclared = declaredMimeType.toLowerCase().trim();
    const effectiveDeclared = normalizedDeclared === "image/jpg" ? "image/jpeg" : normalizedDeclared;
    if (!REVIEW_ALLOWED_MIME_TYPES.includes(effectiveDeclared as AllowedMimeType)) {
      throw new ReviewImageError(
        `Unsupported image format '${declaredMimeType}'. Only JPEG, PNG, and WebP are allowed.`,
        400
      );
    }
    // Reject MIME spoofing / mismatch against magic bytes
    if (effectiveDeclared !== detected.mimeType) {
      throw new ReviewImageError(
        "Image file content does not match its declared format.",
        400
      );
    }
  }

  // Reject extension vs detected magic-byte mismatch (e.g. PNG disguised as .jpg)
  if (originalFilename) {
    const ext = path.extname(path.basename(originalFilename).toLowerCase());
    if (ext) {
      const extMatches =
        (detected.mimeType === "image/jpeg" && (ext === ".jpg" || ext === ".jpeg")) ||
        (detected.mimeType === "image/png" && ext === ".png") ||
        (detected.mimeType === "image/webp" && ext === ".webp");
      if (!extMatches) {
        throw new ReviewImageError(
          "Image file extension does not match its actual content format.",
          400
        );
      }
    }
  }

  const dims = extractImageDimensions(buffer, detected.mimeType);
  if (!dims || dims.width < 1 || dims.height < 1) {
    throw new ReviewImageError("Unable to verify image dimensions. Please upload a valid photo.", 400);
  }
  if (dims.width > REVIEW_MAX_IMAGE_DIMENSION || dims.height > REVIEW_MAX_IMAGE_DIMENSION) {
    throw new ReviewImageError(
      `Image dimensions exceed maximum allowed size of ${REVIEW_MAX_IMAGE_DIMENSION}×${REVIEW_MAX_IMAGE_DIMENSION}px.`,
      400
    );
  }
  if (dims.width * dims.height > REVIEW_MAX_IMAGE_PIXELS) {
    throw new ReviewImageError(
      "Image resolution exceeds maximum allowed pixel limit (20 MP).",
      400
    );
  }

  const sanitizedBuffer = stripImageMetadata(buffer, detected.mimeType);
  if (sanitizedBuffer.length === 0 || sanitizedBuffer.length > REVIEW_MAX_IMAGE_SIZE_BYTES) {
    throw new ReviewImageError("Image processing produced an invalid file size.", 400);
  }

  return {
    buffer: sanitizedBuffer,
    mimeType: detected.mimeType,
    extension: detected.extension,
    width: dims.width,
    height: dims.height,
    sizeBytes: sanitizedBuffer.length,
  };
}

export async function saveReviewImageToPrivateStorage(
  sanitized: SanitizedReviewImage,
  sanitizedThumb?: SanitizedReviewImage | null
): Promise<{ storageKey: string; thumbStorageKey: string | null }> {
  const uploadDir = getReviewUploadDir();
  await fs.promises.mkdir(uploadDir, { recursive: true });

  const baseId = crypto.randomUUID();
  const storageKey = `${baseId}${sanitized.extension}`;
  const targetPath = resolveSafeReviewImagePath(storageKey);

  await fs.promises.writeFile(targetPath, sanitized.buffer, { mode: 0o640 });

  let thumbStorageKey: string | null = null;
  if (sanitizedThumb) {
    thumbStorageKey = `${baseId}-thumb${sanitizedThumb.extension}`;
    const thumbPath = resolveSafeReviewImagePath(thumbStorageKey);
    try {
      await fs.promises.writeFile(thumbPath, sanitizedThumb.buffer, { mode: 0o640 });
    } catch {
      // Non-fatal: fall back to serving the main sanitized image
      thumbStorageKey = null;
    }
  }

  return { storageKey, thumbStorageKey };
}

export async function readReviewImageFromPrivateStorage(
  storageKey: string
): Promise<Buffer | null> {
  const resolvedPath = resolveSafeReviewImagePath(storageKey);
  try {
    return await fs.promises.readFile(resolvedPath);
  } catch {
    return null;
  }
}

export async function deleteReviewImageFromPrivateStorage(
  storageKey: string,
  thumbStorageKey?: string | null
): Promise<void> {
  const targets = [storageKey];
  if (thumbStorageKey) {
    targets.push(thumbStorageKey);
  }
  for (const key of targets) {
    try {
      const resolvedPath = resolveSafeReviewImagePath(key);
      await fs.promises.unlink(resolvedPath);
    } catch {
      // Already deleted or non-existent
    }
  }
}
