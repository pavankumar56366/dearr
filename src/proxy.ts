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
