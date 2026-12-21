import "server-only";
import crypto from "node:crypto";

export type SecurityEventSeverity = "info" | "warn" | "error";

export interface SecurityEventInput {
  event: string;
  severity?: SecurityEventSeverity;
  route?: string;
  ip?: string | null;
  userId?: string | null;
  email?: string | null;
  reason?: string;
  statusCode?: number;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

const SENSITIVE_KEY_PATTERN =
  /pass(word)?|secret|token|otp|auth(orization)?|cookie|api[-_]?key|signature|card|upi/i;

/**
 * Produces a short non-reversible SHA-256 fingerprint for privacy-safe logging.
 * Never logs raw email addresses or credentials.
 */
export function hashForSecurityLog(value: string): string {
  return crypto
    .createHash("sha256")
    .update(value.trim().toLowerCase())
    .digest("hex")
    .slice(0, 12);
}

/**
 * Extracts and sanitizes the caller IP address from proxy headers.
 * Returns "unknown" when missing or malformed so callers do not falsely share
 * a loopback bucket in production.
 *
 * NOTE: On Hostinger / reverse-proxy deployments, ensure the upstream proxy
 * overwrites X-Forwarded-For / X-Real-IP rather than appending untrusted values.
 */
export function getClientIp(request: Request): string {
  const candidates = [
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
    request.headers.get("x-real-ip")?.trim(),
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const cleaned = candidate.slice(0, 64);
    if (/^[0-9a-fA-F:.]+$/.test(cleaned)) {
      return cleaned;
    }
  }

  return "unknown";
}

/**
 * Returns true only in non-production environments for local loopback callers.
 * Prevents spoofed X-Forwarded-For: 127.0.0.1 headers from relaxing rate limits
 * in production.
 */
export function isDevLoopbackIp(ip: string): boolean {
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return ip === "127.0.0.1" || ip === "::1" || ip === "localhost";
}

/**
 * Validates that a redirect target is a strictly relative same-origin path.
 * Blocks protocol-relative URLs (//evil.com), backslash bypasses (/\evil.com),
 * absolute URLs, and control characters.
 */
export function sanitizeSafeRelativeRedirect(
  raw: string | null | undefined,
  fallback = "/account"
): string {
  if (!raw || typeof raw !== "string") return fallback;
  const candidate = raw.trim();
  if (!candidate || candidate.length > 512) return fallback;
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return fallback;
  if (candidate.includes("\\") || /[\u0000-\u001F\u007F]/.test(candidate)) {
    return fallback;
  }
  try {
    const parsed = new URL(candidate, "https://dearr.invalid");
    if (parsed.origin !== "https://dearr.invalid") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Safely decodes a dynamic URL path segment without throwing URIError on malformed input.
 */
export function safeDecodePathParam(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/**
 * Strips CR/LF characters from header-bound email strings as defense-in-depth
 * against header injection.
 */
export function sanitizeEmailHeaderValue(value: string): string {
  return String(value || "").replace(/[\r\n]+/g, " ").trim();
}

/**
 * Validates that an external URL uses http(s) before exposing it in API payloads or links.
 */
export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Emits a structured single-line JSON security event log.
 * Strips sensitive keys and hashes email addresses to prevent credential/PII leakage.
 */
export function logSecurityEvent(input: SecurityEventInput): void {
  const severity = input.severity ?? "warn";
  const payload: Record<string, unknown> = {
    ts: new Date().toISOString(),
    event: input.event,
    severity,
  };

  if (input.route) payload.route = input.route;
  if (input.ip) payload.ip = input.ip;
  if (input.userId) payload.userId = input.userId;
  if (input.email) payload.emailHash = hashForSecurityLog(input.email);
  if (input.reason) payload.reason = input.reason.slice(0, 200);
  if (typeof input.statusCode === "number") payload.statusCode = input.statusCode;

  if (input.metadata) {
    const safeMeta: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(input.metadata)) {
      if (v === undefined || SENSITIVE_KEY_PATTERN.test(k)) continue;
      if (typeof v === "string") {
        safeMeta[k] = v.slice(0, 160);
      } else {
        safeMeta[k] = v;
      }
    }
    if (Object.keys(safeMeta).length > 0) {
      payload.meta = safeMeta;
    }
  }

  const line = `[DEARR_SECURITY] ${JSON.stringify(payload)}`;
  if (severity === "error") {
    console.error(line);
  } else if (severity === "info") {
    console.info(line);
  } else {
    console.warn(line);
  }
}
