import { NextRequest, NextResponse } from "next/server";

const MARKDOWN_PATHS = [
  "/",
  "/shop",
  "/about",
  "/how-it-works",
  "/contact",
  "/privacy",
  "/terms",
];

function isMarkdownEligiblePath(pathname: string): boolean {
  if (MARKDOWN_PATHS.includes(pathname)) return true;
  if (pathname.startsWith("/product/")) return true;
  return false;
}

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // Enforce HTTPS for external plain-HTTP traffic forwarded behind a reverse proxy in production
  if (process.env.NODE_ENV === "production") {
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    const hostHeader = (
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host")?.split(",")[0]?.trim() ||
      ""
    ).toLowerCase();
    const isLoopback =
      hostHeader.startsWith("localhost") ||
      hostHeader.startsWith("127.0.0.1") ||
      hostHeader.startsWith("[::1]");

    if (forwardedProto === "http" && !isLoopback) {
      const canonicalBase = (process.env.NEXT_PUBLIC_APP_URL || "https://dearr.in").trim();
      try {
        const canonicalOrigin = new URL(canonicalBase).origin;
        const redirectUrl = new URL(`${pathname}${request.nextUrl.search}`, canonicalOrigin);
        return NextResponse.redirect(redirectUrl, 308);
      } catch {
        // Fall through if configured origin is malformed
      }
    }
  }

  if (
    (request.method === "GET" || request.method === "HEAD") &&
    isMarkdownEligiblePath(pathname)
  ) {
    const accept = (request.headers.get("accept") || "").toLowerCase();
    if (accept.includes("text/markdown")) {
      const targetUrl = request.nextUrl.clone();
      targetUrl.pathname = "/api/markdown";
      targetUrl.search = "";
      targetUrl.searchParams.set("path", pathname);
      const search = searchParams.get("search");
      const category = searchParams.get("category");
      if (search) targetUrl.searchParams.set("search", search);
      if (category) targetUrl.searchParams.set("category", category);
      return NextResponse.rewrite(targetUrl);
    }
  }

  const response = NextResponse.next();
  response.headers.set("Vary", "Accept");
  return response;
}

export const config = {
  matcher: [
    "/",
    "/shop",
    "/product/:path*",
    "/about",
    "/how-it-works",
    "/contact",
    "/privacy",
    "/terms",
  ],
};
