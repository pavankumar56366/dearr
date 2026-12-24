import assert from "node:assert/strict";
import Module from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Mock 'server-only' for standalone Node/tsx execution
const origRequire = (Module.prototype as unknown as { require: (id: string) => unknown }).require;
(Module.prototype as unknown as { require: (id: string) => unknown }).require = function (id: string) {
  if (id === "server-only") return {};
  return origRequire.call(this, id);
};

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}:`, err instanceof Error ? err.message : err);
  }
}

async function run() {
  console.log("=== Dearr Security Hardening Unit Tests ===\n");

  const sec = await import("../src/lib/server/security-log");
  const auth = await import("../src/lib/server/auth");
  const storage = await import("../src/lib/server/product-storage");

  await test("getClientIp extracts first valid IPv4 from x-forwarded-for", () => {
    const req = new Request("https://dearr.in/", {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
    });
    assert.equal(sec.getClientIp(req), "203.0.113.10");
  });

  await test("getClientIp falls back to 'unknown' when headers are missing or malformed", () => {
    const missing = new Request("https://dearr.in/");
    assert.equal(sec.getClientIp(missing), "unknown");
    const injected = new Request("https://dearr.in/", {
      headers: { "x-forwarded-for": "127.0.0.1; DROP TABLE users" },
    });
    assert.equal(sec.getClientIp(injected), "unknown");
  });

  await test("isDevLoopbackIp returns false in production even for 127.0.0.1", () => {
    const env = process.env as Record<string, string | undefined>;
    const prev = env.NODE_ENV;
    try {
      env.NODE_ENV = "production";
      assert.equal(sec.isDevLoopbackIp("127.0.0.1"), false);
      assert.equal(sec.isDevLoopbackIp("::1"), false);
      env.NODE_ENV = "development";
      assert.equal(sec.isDevLoopbackIp("127.0.0.1"), true);
    } finally {
      env.NODE_ENV = prev;
    }
  });

  await test("sanitizeSafeRelativeRedirect blocks open redirects and backslash bypasses", () => {
    assert.equal(sec.sanitizeSafeRelativeRedirect("https://evil.com/phish"), "/account");
    assert.equal(sec.sanitizeSafeRelativeRedirect("//evil.com/phish"), "/account");
    assert.equal(sec.sanitizeSafeRelativeRedirect("/\\evil.com"), "/account");
    assert.equal(sec.sanitizeSafeRelativeRedirect("/ok\r\nSet-Cookie: evil=1"), "/account");
    assert.equal(sec.sanitizeSafeRelativeRedirect("/product/lamp?color=red#reviews"), "/product/lamp?color=red#reviews");
    assert.equal(sec.sanitizeSafeRelativeRedirect("/evil", ""), "/evil");
  });

  await test("safeDecodePathParam handles valid UTF-8 and rejects malformed percent-encoding", () => {
    assert.equal(sec.safeDecodePathParam("dragon%20lamp"), "dragon lamp");
    assert.equal(sec.safeDecodePathParam("%E0%A4%A"), null);
  });

  await test("sanitizeEmailHeaderValue strips CR/LF header injection attempts", () => {
    const dirty = "user@example.com\r\nBcc: attacker@evil.com";
    assert.equal(sec.sanitizeEmailHeaderValue(dirty).includes("\r"), false);
    assert.equal(sec.sanitizeEmailHeaderValue(dirty).includes("\n"), false);
  });

  await test("sanitizeHttpUrl blocks javascript: and data: URLs", () => {
    assert.equal(sec.sanitizeHttpUrl("javascript:alert(1)"), null);
    assert.equal(sec.sanitizeHttpUrl("data:text/html,<script>alert(1)</script>"), null);
    assert.equal(sec.sanitizeHttpUrl("https://shiprocket.co/tracking/12345"), "https://shiprocket.co/tracking/12345");
  });

  await test("logSecurityEvent redacts secrets and hashes email addresses", () => {
    const captured: string[] = [];
    const origWarn = console.warn;
    console.warn = (msg: string) => captured.push(String(msg));
    try {
      sec.logSecurityEvent({
        event: "unit_test_event",
        email: "victim@example.com",
        metadata: {
          password: "SuperSecretPassword!",
          token: "eyJhbGciOiJIUzI1NiJ9",
          apiKey: "re_secret_123",
          otp: "123456",
          safeFlag: true,
        },
      });
    } finally {
      console.warn = origWarn;
    }
    const line = captured[0] || "";
    assert.ok(line.startsWith("[DEARR_SECURITY]"));
    assert.equal(line.includes("victim@example.com"), false);
    assert.equal(line.includes("SuperSecretPassword!"), false);
    assert.equal(line.includes("eyJhbGciOiJIUzI1NiJ9"), false);
    assert.equal(line.includes("re_secret_123"), false);
    assert.equal(line.includes("123456"), false);
    assert.equal(line.includes("emailHash"), true);
    assert.equal(line.includes('"safeFlag":true'), true);
  });

  await test("assertSafeOrigin enforces trusted origins and rejects hostile/null origins", () => {
    const hostile = new Request("https://dearr.in/api/orders", {
      method: "POST",
      headers: { host: "dearr.in", origin: "https://evil.example" },
    });
    assert.throws(() => auth.assertSafeOrigin(hostile));

    const nullOrigin = new Request("https://dearr.in/api/orders", {
      method: "POST",
      headers: { host: "dearr.in", origin: "null" },
    });
    assert.throws(() => auth.assertSafeOrigin(nullOrigin));

    const badHost = new Request("https://evil.example/api/orders", {
      method: "POST",
      headers: { host: "evil.example", origin: "https://dearr.in" },
    });
    assert.throws(() => auth.assertSafeOrigin(badHost));

    const valid = new Request("https://dearr.in/api/orders", {
      method: "POST",
      headers: { host: "dearr.in", origin: "https://dearr.in" },
    });
    assert.doesNotThrow(() => auth.assertSafeOrigin(valid));
  });

  await test("session JWT preserves tokenVersion and rejects tampered tokens", async () => {
    const prevSecret = process.env.AUTH_SECRET;
    process.env.AUTH_SECRET = crypto.randomBytes(32).toString("hex");
    try {
      const token = await auth.createSessionToken({
        id: "user-123",
        email: "a@example.com",
        fullName: "Alice",
        role: "customer",
        tokenVersion: 4,
      });
      const verified = await auth.verifySessionToken(token);
      assert.equal(verified?.sub, "user-123");
      assert.equal(verified?.tokenVersion, 4);
      const tampered = token.slice(0, -3) + "xxx";
      assert.equal(await auth.verifySessionToken(tampered), null);
    } finally {
      process.env.AUTH_SECRET = prevSecret;
    }
  });

  await test("validateProductImage rejects SVG, mismatched MIME, and mismatched extension", () => {
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const svgBytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

    assert.throws(() => storage.validateProductImage(svgBytes, "bad.svg", "image/svg+xml"));
    assert.throws(() => storage.validateProductImage(pngBytes, "pic.png", "image/jpeg"));
    assert.throws(() => storage.validateProductImage(pngBytes, "pic.jpg", "image/png"));

    const ok = storage.validateProductImage(pngBytes, "pic.png", "image/png");
    assert.equal(ok.mimeType, "image/png");
    assert.equal(ok.extension, ".png");
  });

  await test("resolveSessionTtl and JWT expiry honor rememberMe safely", async () => {
    const remembered = auth.resolveSessionTtl(true);
    const short = auth.resolveSessionTtl(false);
    const fallback = auth.resolveSessionTtl(undefined);
    assert.equal(remembered.expiresIn, "30d");
    assert.equal(remembered.maxAgeSeconds, 30 * 24 * 60 * 60);
    assert.equal(short.expiresIn, "24h");
    assert.equal(short.maxAgeSeconds, 24 * 60 * 60);
    assert.equal(fallback.expiresIn, "7d");
    assert.equal(fallback.maxAgeSeconds, 7 * 24 * 60 * 60);

    const cookieOpts = auth.getSessionCookieOptions(remembered.maxAgeSeconds);
    assert.equal(cookieOpts.maxAge, 30 * 24 * 60 * 60);
    assert.equal(cookieOpts.httpOnly, true);
    assert.equal(cookieOpts.sameSite, "lax");

    const prevSecret = process.env.AUTH_SECRET;
    process.env.AUTH_SECRET = crypto.randomBytes(32).toString("hex");
    try {
      const shortToken = await auth.createSessionToken(
        { id: "u1", email: "a@example.com", fullName: "Alice", role: "customer" },
        short.expiresIn
      );
      const longToken = await auth.createSessionToken(
        { id: "u1", email: "a@example.com", fullName: "Alice", role: "customer" },
        remembered.expiresIn
      );
      const shortPayload = await auth.verifySessionToken(shortToken);
      const longPayload = await auth.verifySessionToken(longToken);
      assert.equal((shortPayload?.exp ?? 0) - (shortPayload?.iat ?? 0), 24 * 60 * 60);
      assert.equal((longPayload?.exp ?? 0) - (longPayload?.iat ?? 0), 30 * 24 * 60 * 60);
    } finally {
      process.env.AUTH_SECRET = prevSecret;
    }
  });

  await test("otp.ts contains no hardcoded fallback secret", () => {
    const otpSource = fs.readFileSync(path.resolve("src/lib/server/otp.ts"), "utf8");
    assert.equal(otpSource.includes("dearr_fallback_secret_key"), false);
  });

  console.log(`\nSecurity unit results: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run();
