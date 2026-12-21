import { NextRequest } from "next/server";
import { assertSafeOrigin, checkRateLimit, jsonPrivate } from "@/lib/server";
import { confirmPasswordReset, OtpError } from "@/lib/server/otp";
import { getClientIp, isDevLoopbackIp, logSecurityEvent } from "@/lib/server/security-log";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/password-reset/confirm
 *
 * Consumes the validated OTP and securely updates the customer's password.
 * - Applies per-IP rate limiting.
 * - Validates minimum/maximum password length (8-72 chars).
 * - Hashes password using bcrypt (10 rounds).
 * - Increments customer token_version, revoking all existing active sessions.
 * - Atomically marks OTP as consumed, preventing replay.
 */
export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);

  try {
    assertSafeOrigin(request);

    const maxAttempts = isDevLoopbackIp(clientIp) ? 100 : 10;
    const rl = await checkRateLimit(`otp_confirm:ip:${clientIp}`, maxAttempts, 900, true, true);
    if (!rl.allowed) {
      logSecurityEvent({
        event: "password_reset_confirm_rate_limited",
        route: "/api/auth/password-reset/confirm",
        ip: clientIp,
        statusCode: 429,
      });
      return jsonPrivate(
        { ok: false, error: "Too many password reset attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonPrivate(
        { ok: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonPrivate(
        { ok: false, error: "Request body must be a JSON object" },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const result = await confirmPasswordReset({
      resetToken: typeof payload.resetToken === "string" ? payload.resetToken : undefined,
      email: typeof payload.email === "string" ? payload.email : undefined,
      otp: typeof payload.otp === "string" ? payload.otp : undefined,
      newPassword:
        typeof payload.password === "string"
          ? payload.password
          : typeof payload.newPassword === "string"
          ? payload.newPassword
          : undefined,
      confirmPassword:
        typeof payload.confirmPassword === "string" ? payload.confirmPassword : undefined,
    });

    return jsonPrivate(result, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof OtpError) {
      return jsonPrivate(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }

    logSecurityEvent({
      event: "password_reset_confirm_error",
      severity: "error",
      route: "/api/auth/password-reset/confirm",
      ip: clientIp,
      reason: err instanceof Error ? err.message : "Unknown error",
      statusCode: 500,
    });
    return jsonPrivate(
      { ok: false, error: "An unexpected error occurred while updating your password." },
      { status: 500 }
    );
  }
}
