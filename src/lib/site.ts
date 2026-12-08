export const DEFAULT_SITE_URL = "https://dearr.in";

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
