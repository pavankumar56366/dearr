import { NextRequest } from "next/server";
import { z } from "zod";
import { assertSafeOrigin, handleAuthError, jsonPrivate } from "@/lib/server";
import { getStoreSettings, checkRateLimit } from "@/lib/server/settings";
import { sendContactMessage } from "@/lib/server/email";
import { getClientIp, logSecurityEvent, sanitizeEmailHeaderValue } from "@/lib/server/security-log";

const enquiry = z.object({
  name: z.string().trim().max(100),
  email: z.email().max(254),
  phone: z.string().trim().max(32),
  comment: z.string().trim().min(1).max(3000),
});

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  try {
    assertSafeOrigin(request);
    const input = enquiry.safeParse(await request.json().catch(() => null));
    if (!input.success) return jsonPrivate({ error: "Check your email and message." }, { status: 400 });
    const limit = await checkRateLimit("contact:" + ip, 5, 3600);
    if (!limit.allowed) {
      logSecurityEvent({ event: "contact_rate_limited", route: "/api/contact", ip, statusCode: 429 });
      return jsonPrivate(
        { error: "Please try again later." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }
    const { name, email, phone, comment } = input.data;
    const safeEmail = sanitizeEmailHeaderValue(email);
    const settings = await getStoreSettings();
    const sent = await sendContactMessage(
      settings.supportEmail,
      safeEmail,
      [name && "Name: " + name, "Email: " + safeEmail, phone && "Phone: " + phone, "", comment].join("\n")
    );
    if (!sent) return jsonPrivate({ error: "Your message could not be sent. Please try again later." }, { status: 503 });
    return jsonPrivate({ ok: true });
  } catch (err) {
    return handleAuthError(err, "Unable to send your message.");
  }
}
