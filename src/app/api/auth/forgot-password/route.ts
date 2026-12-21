import { NextRequest } from "next/server";
import { assertSafeOrigin, jsonPrivate } from "@/lib/server";
import { requestPasswordResetOtp, OtpError } from "@/lib/server/otp";
import { getClientIp, logSecurityEvent } from "@/lib/server/security-log";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/forgot-password
 *
 * Initiates the password recovery OTP flow.
 * - Applies IP-based throttling.
 * - Applies concurrency-safe daily account limit (max 2 requests per account per UTC day).
 * - Issues a cryptographically secure 6-digit OTP with a 10-minute expiry for eligible accounts.
 * - Dispatches transactional email via Resend.
 * - Returns a generic public response preventing account enumeration.
 */
export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);

  try {
    assertSafeOrigin(request);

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

    const email = (body as Record<string, unknown>).email;
    if (typeof email !== "string" || !email.trim()) {
      return jsonPrivate(
        { ok: false, error: "Please enter a valid email address" },
        { status: 400 }
      );
    }

    const result = await requestPasswordResetOtp({
      email,
      clientIp,
    });

    return jsonPrivate(result, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof OtpError) {
      const headers: Record<string, string> = {};
      if (err.retryAfterSeconds) {
        headers["Retry-After"] = String(err.retryAfterSeconds);
      }
      return jsonPrivate(
        { ok: false, error: err.message },
        { status: err.statusCode, headers }
      );
    }

    logSecurityEvent({
      event: "forgot_password_error",
      severity: "error",
      route: "/api/auth/forgot-password",
      ip: clientIp,
      reason: err instanceof Error ? err.message : "Unknown error",
      statusCode: 500,
    });
    return jsonPrivate(
      { ok: false, error: "An unexpected error occurred while processing your request." },
      { status: 500 }
    );
  }
}
