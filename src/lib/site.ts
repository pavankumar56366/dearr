export const DEFAULT_SITE_URL = "https://dearr.in";
export const BRAND_OG_FALLBACK_PATH = "/brand/dearr-og-fallback.jpg";
export const BRAND_OG_FALLBACK_WIDTH = 1024;
export const BRAND_OG_FALLBACK_HEIGHT = 814;

export function normalizeSiteUrl(raw?: string | null): string {
  const candidate = (raw || "").trim();
  if (!candidate) return DEFAULT_SITE_URL;
  try {
    const parsed = new URL(candidate);
    return parsed.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function getSiteUrl(): string {
  return normalizeSiteUrl(process.env.NEXT_PUBLIC_APP_URL);
}

export function resolveRequestOrigin(requestHeaders?: Headers | null, fallbackOrigin?: string): string {
  if (requestHeaders) {
    const forwardedHost = requestHeaders.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || requestHeaders.get("host")?.split(",")[0]?.trim();
    const forwardedProto = requestHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (host) {
      const proto =
        forwardedProto ||
        (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
      const candidate = `${proto}://${host}`;
      try {
        return new URL(candidate).origin;
      } catch {
        // Fall through
      }
    }
  }
  if (fallbackOrigin) {
    return normalizeSiteUrl(fallbackOrigin);
  }
  return getSiteUrl();
}

/**
 * Returns the canonical public product URL on https://dearr.in for sharing and metadata.
 */
export function getCanonicalProductUrl(slug: string): string {
  const cleanSlug = (slug || "").trim();
  return `${DEFAULT_SITE_URL}/product/${encodeURIComponent(cleanSlug)}`;
}

/**
 * Converts a stored product image path or URL to a publicly accessible absolute HTTPS URL
 * on https://dearr.in, falling back to the branded Dearr Open Graph artwork when unavailable.
 */
export function toProductionHttpsAssetUrl(
  rawUrl?: string | null,
  fallbackPath: string = BRAND_OG_FALLBACK_PATH
): string {
  const fallbackAbsolute = `${DEFAULT_SITE_URL}${fallbackPath.startsWith("/") ? fallbackPath : `/${fallbackPath}`}`;
  const trimmed = (rawUrl || "").trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return fallbackAbsolute;
  }

  if (trimmed.startsWith("//")) {
    return `https:${trimmed}`;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0") {
        return `${DEFAULT_SITE_URL}${parsed.pathname}${parsed.search}`;
      }
      if (host === "dearr.in" || host === "www.dearr.in") {
        return `https://dearr.in${parsed.pathname}${parsed.search}`;
      }
      if (parsed.protocol === "http:") {
        parsed.protocol = "https:";
      }
      return parsed.toString();
    } catch {
      return fallbackAbsolute;
    }
  }

  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${DEFAULT_SITE_URL}${normalizedPath}`;
}

/**
 * Produces a concise social sharing / Open Graph description snippet.
 */
export function buildProductShareDescription(
  description?: string | null,
  maxLength = 155
): string {
  const fallback = "Discover adorable 3D-printed gifts and collectibles from Dearr.";
  const cleaned = (description || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return fallback;
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}
