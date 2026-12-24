import { NextResponse } from "next/server";
import {
  findProfileByEmail,
  createProfile,
  hashPassword,
  createSessionToken,
  resolveSessionTtl,
  setSessionCookie,
  attachSessionCookie,
  checkRateLimit,
  assertSafeOrigin,
  jsonPrivate,
  AuthError,
} from "@/lib/server";
import {
  getClientIp,
  isDevLoopbackIp,
  logSecurityEvent,
} from "@/lib/server/security-log";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const clientIp = getClientIp(request);

  try {
    assertSafeOrigin(request);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Request body must be a JSON object" },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const isLocalLoopback = isDevLoopbackIp(clientIp);
    const maxSignupsPerIp = isLocalLoopback ? 100 : 5;
    const signupRateKey = `signup:ip:${clientIp}`;

    // Pre-check before field validation (fail-closed)
    const preCheck = await checkRateLimit(signupRateKey, maxSignupsPerIp, 3600, false, true);
    if (!preCheck.allowed) {
      logSecurityEvent({
        event: "signup_rate_limited",
        route: "/api/auth/signup",
        ip: clientIp,
        statusCode: 429,
      });
      return NextResponse.json(
        {
          ok: false,
          error: `Too many accounts registered from this network. Please try again in ${preCheck.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(preCheck.retryAfterSeconds),
          },
        }
      );
    }

    const rawName = payload.name ?? payload.fullName;
    const rawEmail = payload.email;
    const rawPassword = payload.password;
    const rawPhone = payload.phone;

    if (payload.rememberMe !== undefined && typeof payload.rememberMe !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "Invalid rememberMe option" },
        { status: 400 }
      );
    }
    const rememberMe = payload.rememberMe;

    // Validate Name
    if (!rawName || typeof rawName !== "string") {
      return NextResponse.json(
        { ok: false, error: "Please enter your full name" },
        { status: 400 }
      );
    }
    const name = rawName.trim();
    if (name.length < 2) {
      return NextResponse.json(
        { ok: false, error: "Full name must be at least 2 characters" },
        { status: 400 }
      );
    }
    if (name.length > 150) {
      return NextResponse.json(
        { ok: false, error: "Full name cannot exceed 150 characters" },
        { status: 400 }
      );
    }

    // Validate Email
    if (!rawEmail || typeof rawEmail !== "string") {
      return NextResponse.json(
        { ok: false, error: "Please enter your email address" },
        { status: 400 }
      );
    }
    const email = rawEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(email) || email.length > 255) {
      return NextResponse.json(
        { ok: false, error: "Please enter a valid email address" },
        { status: 400 }
      );
    }

    // Validate Password
    if (!rawPassword || typeof rawPassword !== "string") {
      return NextResponse.json(
        { ok: false, error: "Please enter a password" },
        { status: 400 }
      );
    }
    if (rawPassword.length < 8) {
      return NextResponse.json(
        { ok: false, error: "Password must be at least 8 characters long" },
        { status: 400 }
      );
    }
    if (rawPassword.length > 72) {
      return NextResponse.json(
        { ok: false, error: "Password cannot exceed 72 characters" },
        { status: 400 }
      );
    }

    // Validate Phone (optional)
    let phone: string | null = null;
    if (rawPhone && typeof rawPhone === "string") {
      const trimmedPhone = rawPhone.trim();
      if (trimmedPhone.length > 0) {
        if (trimmedPhone.length > 30) {
          return NextResponse.json(
            { ok: false, error: "Phone number cannot exceed 30 characters" },
            { status: 400 }
          );
        }
        phone = trimmedPhone;
      }
    }

    // Check if user already exists
    const existing = await findProfileByEmail(email);
    if (existing) {
      return NextResponse.json(
        { ok: false, error: "An account with this email address already exists" },
        { status: 409 }
      );
    }

    // Atomically reserve a signup slot before creating the profile to prevent concurrent bursts
    const ipCheck = await checkRateLimit(signupRateKey, maxSignupsPerIp, 3600, true, true);
    if (!ipCheck.allowed) {
      logSecurityEvent({
        event: "signup_rate_limited",
        route: "/api/auth/signup",
        ip: clientIp,
        statusCode: 429,
      });
      return NextResponse.json(
        {
          ok: false,
          error: `Too many accounts registered from this network. Please try again in ${ipCheck.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(ipCheck.retryAfterSeconds),
          },
        }
      );
    }

    // Hash password securely with bcrypt
    const passwordHash = await hashPassword(rawPassword);

    // Create profile in Hostinger MySQL (always customer role; client cannot self-assign admin)
    const newUser = await createProfile({
      email,
      fullName: name,
      passwordHash,
      phone,
      role: "customer",
    });

    logSecurityEvent({
      event: "signup_succeeded",
      severity: "info",
      route: "/api/auth/signup",
      ip: clientIp,
      userId: newUser.id,
      statusCode: 201,
    });

    // Create signed session token with server-controlled TTL
    const { expiresIn, maxAgeSeconds } = resolveSessionTtl(rememberMe);
    const token = await createSessionToken(newUser, expiresIn);
    await setSessionCookie(token, maxAgeSeconds);

    // Return sanitized customer data (never expose password_hash)
    const response = jsonPrivate(
      {
        ok: true,
        user: {
          id: newUser.id,
          email: newUser.email,
          fullName: newUser.fullName,
          phone: newUser.phone,
          role: newUser.role,
          createdAt: newUser.createdAt,
        },
      },
      { status: 201 }
    );

    attachSessionCookie(response, token, maxAgeSeconds);
    return response;
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      logSecurityEvent({
        event: "signup_csrf_or_auth_rejected",
        route: "/api/auth/signup",
        ip: clientIp,
        reason: err.message,
        statusCode: err.statusCode,
      });
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    const message = err instanceof Error ? err.message : "Internal server error";
    logSecurityEvent({
      event: "signup_error",
      severity: "error",
      route: "/api/auth/signup",
      ip: clientIp,
      reason: message,
      statusCode: 500,
    });
    return NextResponse.json(
      { ok: false, error: "Registration failed. Please try again later." },
      { status: 500 }
    );
  }
}
