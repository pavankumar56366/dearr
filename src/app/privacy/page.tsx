import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/customer/home";
import { DEFAULT_ADMIN_SETTINGS } from "@/lib/admin-settings";
import { getStoreSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy Policy — Dearr | 3D Printed Products",
  description:
    "Read Dearr's privacy policy covering customer account data, order fulfillment details, payment processing security, and support contact information.",
  alternates: {
    canonical: "/privacy",
  },
};

export default async function PrivacyPage() {
  let settings = DEFAULT_ADMIN_SETTINGS;
  try {
    settings = await getStoreSettings();
  } catch {
    // Use default settings when DB is unavailable
  }

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-neutral-900 flex flex-col">
      <main className="flex-1 py-14 px-4 sm:px-6 lg:px-8">
        <article className="max-w-3xl mx-auto rounded-3xl bg-white p-7 md:p-10 border border-neutral-200/80 space-y-6">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-neutral-900">
              Privacy Policy
            </h1>
            <p className="mt-2 text-sm text-neutral-500">
              Effective for orders and accounts on {settings.storeName} (dearr.in)
            </p>
          </div>

          <section className="space-y-2 text-sm text-neutral-700 leading-relaxed">
            <h2 className="text-lg font-bold text-neutral-900">1. Information We Collect</h2>
            <p>
              When you browse, create an account, or place an order on Dearr, we collect the
              information needed to process and deliver your order, including your name, email
              address, phone number, shipping address, and order items.
            </p>
          </section>

          <section className="space-y-2 text-sm text-neutral-700 leading-relaxed">
            <h2 className="text-lg font-bold text-neutral-900">2. How We Use Your Data</h2>
            <p>
              We use your information strictly to manufacture custom 3D printed items, calculate
              shipping, dispatch parcels through courier partners, send order status notifications,
              and provide customer support.
            </p>
          </section>

          <section className="space-y-2 text-sm text-neutral-700 leading-relaxed">
            <h2 className="text-lg font-bold text-neutral-900">3. Payments & Security</h2>
            <p>
              Online payments are processed through Razorpay over encrypted connections. Dearr does
              not store raw card numbers, UPI PINs, or banking credentials on our servers.
            </p>
          </section>

          <section className="space-y-2 text-sm text-neutral-700 leading-relaxed">
            <h2 className="text-lg font-bold text-neutral-900">4. Contact & Data Requests</h2>
            <p>
              For questions about your personal information or account deletion requests, email{" "}
              <a
                href={`mailto:${settings.supportEmail}`}
                className="underline font-medium text-neutral-900"
              >
                {settings.supportEmail}
              </a>{" "}
              or call{" "}
              <a
                href={`tel:${settings.supportPhone.replace(/[^+\d]/g, "")}`}
                className="underline font-medium text-neutral-900"
              >
                {settings.supportPhone}
              </a>
              .
            </p>
          </section>

          <div className="pt-4 border-t border-neutral-200 flex gap-4 text-sm font-medium">
            <Link href="/terms" className="underline text-neutral-700 hover:text-neutral-900">
              Terms of Service
            </Link>
            <Link href="/contact" className="underline text-neutral-700 hover:text-neutral-900">
              Contact Us
            </Link>
          </div>
        </article>
      </main>
      <Footer supportEmail={settings.supportEmail} supportPhone={settings.supportPhone} />
    </div>
  );
}
