import { NextRequest } from "next/server";
import { z } from "zod";
import { assertSafeOrigin, handleAuthError, jsonPrivate } from "@/lib/server";
import { getStoreSettings, checkRateLimit } from "@/lib/server/settings";
import { sendContactMessage } from "@/lib/server/email";

const enquiry = z.object({
  name: z.string().trim().max(100),
  email: z.email().max(254),
  phone: z.string().trim().max(32),
  comment: z.string().trim().min(1).max(3000),
});

export async function POST(request: NextRequest) {
  try {
    assertSafeOrigin(request);
    const input = enquiry.safeParse(await request.json().catch(() => null));
    if (!input.success) return jsonPrivate({ error: "Check your email and message." }, { status: 400 });
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const limit = await checkRateLimit("contact:" + ip, 5, 3600);
    if (!limit.allowed) return jsonPrivate({ error: "Please try again later." }, { status: 429 });
    const { name, email, phone, comment } = input.data;
    const settings = await getStoreSettings();
    const sent = await sendContactMessage(settings.supportEmail, email,
      [name && "Name: " + name, "Email: " + email, phone && "Phone: " + phone, "", comment].join("\n"));
    if (!sent) return jsonPrivate({ error: "Your message could not be sent. Please try again later." }, { status: 503 });
    return jsonPrivate({ ok: true });
  } catch (err) {
    return handleAuthError(err, "Unable to send your message.");
  }
}
