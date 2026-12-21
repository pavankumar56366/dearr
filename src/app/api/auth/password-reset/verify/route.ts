import { NextRequest } from "next/server";
import { assertSafeOrigin, checkRateLimit, jsonPrivate } from "@/lib/server";
import { verifyPasswordResetOtp, OtpError } from "@/lib/server/otp";
import { getClientIp, isDevLoopbackIp, logSecurityEvent } from "@/lib/server/security-log";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/password-reset/verify
 *
 * Verifies a customer's submitted 6-digit OTP against MySQL.
 * - Applies per-IP rate limiting.
 * - Enforces 10-minute expiry window.
 * - Enforces max 5 verification attempts per OTP (row-locked).
 * - Returns a signed single-use resetToken authorizing password update.
 */
export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);

  try {
    assertSafeOrigin(request);

    const maxAttempts = isDevLoopbackIp(clientIp) ? 100 : 15;
    const rl = await checkRateLimit(`otp_verify:ip:${clientIp}`, maxAttempts, 900, true, true);
    if (!rl.allowed) {
      logSecurityEvent({
        event: "otp_verify_rate_limited",
        route: "/api/auth/password-reset/verify",
        ip: clientIp,
        statusCode: 429,
      });
      return jsonPrivate(
        { ok: false, error: "Too many verification attempts. Please try again later." },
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
    const email = typeof payload.email === "string" ? payload.email : "";
    const otp = typeof payload.otp === "string" ? payload.otp : "";

    if (!email || !otp) {
      return jsonPrivate(
        { ok: false, error: "Email and 6-digit verification code are required" },
        { status: 400 }
      );
    }

    const result = await verifyPasswordResetOtp({ email, otp });
    return jsonPrivate(result, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof OtpError) {
      return jsonPrivate(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }

    logSecurityEvent({
      event: "otp_verify_error",
      severity: "error",
      route: "/api/auth/password-reset/verify",
      ip: clientIp,
      reason: err instanceof Error ? err.message : "Unknown error",
      statusCode: 500,
    });
    return jsonPrivate(
      { ok: false, error: "An unexpected error occurred while verifying the code." },
      { status: 500 }
    );
  }
}
