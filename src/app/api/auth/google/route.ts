import { NextResponse } from "next/server";
import {
  buildGoogleAuthUrl,
  generateOAuthState,
  GOOGLE_STATE_COOKIE,
  GOOGLE_STATE_MAX_AGE,
} from "@/lib/server/google-oauth";
import { sanitizeSafeRelativeRedirect } from "@/lib/server/security-log";

/**
 * GET /api/auth/google
 *
 * Initiates the Google OAuth 2.0 authorization flow.
 *
 * 1. Generates a cryptographically random state for CSRF protection.
 * 2. Stores the state in a short-lived HttpOnly cookie.
 * 3. Redirects the browser to Google's authorization endpoint.
 *
 * Security:
 * - State is 32 bytes of crypto-random data (64 hex chars).
 * - Cookie is HttpOnly, SameSite=Lax, Secure in production.
 * - GOOGLE_CLIENT_SECRET is never included in the authorization URL.
 */
const OAUTH_REDIRECT_COOKIE = "dearr_oauth_redirect";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const state = generateOAuthState();
    const authUrl = buildGoogleAuthUrl(state);
    const reqUrl = new URL(request.url);
    const redirectParam = reqUrl.searchParams.get("redirect");
    const safeRedirect = redirectParam
      ? sanitizeSafeRelativeRedirect(redirectParam, "") || null
      : null;

    const isProduction = process.env.NODE_ENV === "production";

    const response = NextResponse.redirect(authUrl);

    // Store the state in a short-lived HttpOnly cookie for CSRF validation in callback
    response.cookies.set(GOOGLE_STATE_COOKIE, state, {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: GOOGLE_STATE_MAX_AGE,
    });

    if (safeRedirect) {
      response.cookies.set(OAUTH_REDIRECT_COOKIE, safeRedirect, {
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
        path: "/",
        maxAge: GOOGLE_STATE_MAX_AGE,
      });
    }

    return response;
  } catch (err) {
    console.error("[Google Auth Init Error]", err instanceof Error ? err.message : err);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") || "https://dearr.in";
    return NextResponse.redirect(
      new URL("/login?error=oauth_config_error", baseUrl)
    );
  }
}
