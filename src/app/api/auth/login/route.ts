import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import {
  findProfileWithPasswordByEmail,
  comparePassword,
  createSessionToken,
  resolveSessionTtl,
  setSessionCookie,
  attachSessionCookie,
  checkRateLimit,
  clearRateLimit,
  assertSafeOrigin,
  jsonPrivate,
  AuthError,
} from "@/lib/server";
import {
  getClientIp,
  isDevLoopbackIp,
  logSecurityEvent,
} from "@/lib/server/security-log";

// Precomputed valid bcrypt hash (cost 10) used when an account does not exist
// to reduce timing side-channels that reveal account existence.
const DUMMY_PASSWORD_HASH =
  "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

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
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    const password = payload.password;

    if (payload.rememberMe !== undefined && typeof payload.rememberMe !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "Invalid rememberMe option" },
        { status: 400 }
      );
    }
    const rememberMe = payload.rememberMe;

    if (!email || email.length > 255) {
      return NextResponse.json(
        { ok: false, error: "Email is required" },
        { status: 400 }
      );
    }

    if (!password || typeof password !== "string" || password.length > 72) {
      return NextResponse.json(
        { ok: false, error: "Invalid email or password" },
        { status: 400 }
      );
    }

    const isLocalLoopback = isDevLoopbackIp(clientIp);
    const maxIpFailures = isLocalLoopback ? 100 : 15;

    const ipRateKey = `login:fail:ip:${clientIp}`;

    // 1. IP-level rate limit check (inspect without incrementing; only record on failure; fail-closed)
    const ipCheck = await checkRateLimit(ipRateKey, maxIpFailures, 900, false, true);
    if (!ipCheck.allowed) {
      logSecurityEvent({
        event: "login_rate_limited_ip",
        route: "/api/auth/login",
        ip: clientIp,
        email,
        statusCode: 429,
      });
      return NextResponse.json(
        {
          ok: false,
          error: `Too many failed login attempts from this network. Please try again in ${ipCheck.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(ipCheck.retryAfterSeconds),
          },
        }
      );
    }

    // 2. Global unknown accounts spray barrier
    // Prevents attackers from rotating client-supplied forwarding headers to bypass IP limits with fake accounts
    const UNKNOWN_ACCOUNTS_LIMIT = 15;
    const unknownAccountsKey = "login:fail:unknown_accounts";
    const unknownCheck = await checkRateLimit(unknownAccountsKey, UNKNOWN_ACCOUNTS_LIMIT, 900, false, true);
    if (!unknownCheck.allowed) {
      logSecurityEvent({
        event: "login_rate_limited_unknown_spray",
        route: "/api/auth/login",
        ip: clientIp,
        statusCode: 429,
      });
      return NextResponse.json(
        {
          ok: false,
          error: `Too many failed login attempts. Please try again in ${unknownCheck.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(unknownCheck.retryAfterSeconds),
          },
        }
      );
    }

    // Lookup user with password hash (restricted server-side operation)
    const userWithPassword = await findProfileWithPasswordByEmail(email);

    // 3. Account-level rate limit check (bounded to existing DB users by internal user ID)
    let accountRateKey: string | null = null;
    if (userWithPassword) {
      accountRateKey = `login:fail:account:${userWithPassword.id}`;
      const accountCheck = await checkRateLimit(accountRateKey, 5, 900, false, true);
      if (!accountCheck.allowed) {
        logSecurityEvent({
          event: "login_rate_limited_account",
          route: "/api/auth/login",
          ip: clientIp,
          userId: userWithPassword.id,
          statusCode: 429,
        });
        return NextResponse.json(
          {
            ok: false,
            error: `Too many failed login attempts for this account. Please try again in ${accountCheck.retryAfterSeconds} seconds.`,
          },
          {
            status: 429,
            headers: {
              "Retry-After": String(accountCheck.retryAfterSeconds),
            },
          }
        );
      }
    }

    // If user does not exist, run a dummy bcrypt compare to reduce timing enumeration,
    // then increment IP failure counter and global unknown accounts limiter.
    if (!userWithPassword) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH).catch(() => false);
      await checkRateLimit(ipRateKey, maxIpFailures, 900, true, true);
      await checkRateLimit(unknownAccountsKey, UNKNOWN_ACCOUNTS_LIMIT, 900, true, true);
      logSecurityEvent({
        event: "login_failed_unknown_account",
        route: "/api/auth/login",
        ip: clientIp,
        email,
        statusCode: 401,
      });
      return NextResponse.json(
        { ok: false, error: "Invalid email or password" },
        { status: 401 }
      );
    }

    // Compare passwords safely
    const isPasswordValid = await comparePassword(
      password,
      userWithPassword.passwordHash
    );

    if (!isPasswordValid) {
      // Record failed attempt against IP and verified account ID
      await checkRateLimit(ipRateKey, maxIpFailures, 900, true, true);
      if (accountRateKey) {
        await checkRateLimit(accountRateKey, 5, 900, true, true);
      }
      logSecurityEvent({
        event: "login_failed_bad_password",
        route: "/api/auth/login",
        ip: clientIp,
        userId: userWithPassword.id,
        statusCode: 401,
      });
      return NextResponse.json(
        { ok: false, error: "Invalid email or password" },
        { status: 401 }
      );
    }

    // Check customer account status (admins are never blocked)
    if (userWithPassword.role !== "admin" && userWithPassword.status === "suspended") {
      logSecurityEvent({
        event: "login_blocked_suspended",
        route: "/api/auth/login",
        ip: clientIp,
        userId: userWithPassword.id,
        statusCode: 403,
      });
      return NextResponse.json(
        { ok: false, error: "Your account has been suspended. Please contact support." },
        { status: 403 }
      );
    }

    // Successful login: clear failure counters for this IP and account
    const keysToClear = [ipRateKey];
    if (accountRateKey) {
      keysToClear.push(accountRateKey);
    }
    await clearRateLimit(keysToClear);

    // Create session token and set HTTP-only cookie with server-controlled TTL
    const { expiresIn, maxAgeSeconds } = resolveSessionTtl(rememberMe);
    const token = await createSessionToken(userWithPassword, expiresIn);
    await setSessionCookie(token, maxAgeSeconds);

    logSecurityEvent({
      event: "login_succeeded",
      severity: "info",
      route: "/api/auth/login",
      ip: clientIp,
      userId: userWithPassword.id,
      statusCode: 200,
      metadata: {
        isAdmin: userWithPassword.role === "admin",
        rememberMe: rememberMe === true,
      },
    });

    // Return sanitized profile with private anti-caching headers
    const response = jsonPrivate(
      {
        ok: true,
        user: {
          id: userWithPassword.id,
          email: userWithPassword.email,
          fullName: userWithPassword.fullName,
          phone: userWithPassword.phone,
          role: userWithPassword.role,
          createdAt: userWithPassword.createdAt,
        },
      },
      { status: 200 }
    );

    attachSessionCookie(response, token, maxAgeSeconds);
    return response;
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      logSecurityEvent({
        event: "login_csrf_or_auth_rejected",
        route: "/api/auth/login",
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
      event: "login_error",
      severity: "error",
      route: "/api/auth/login",
      ip: clientIp,
      reason: message,
      statusCode: 500,
    });
    return NextResponse.json(
      { ok: false, error: "Login failed. Please try again later." },
      { status: 500 }
    );
  }
}
