import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/customer/home";
import { DEFAULT_ADMIN_SETTINGS } from "@/lib/admin-settings";
import { getStoreSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Terms of Service — Dearr | 3D Printed Products",
  description:
    "Terms of service for purchasing 3D printed products, custom orders, shipping, Cash on Delivery, and returns on Dearr.",
  alternates: {
    canonical: "/terms",
  },
};

export default async function TermsPage() {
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
              Terms of Service
            </h1>
            <p className="mt-2 text-sm text-neutral-500">
              Governing purchases and storefront usage on {settings.storeName} (dearr.in)
            </p>
          </div>

          <section className="space-y-2 text-sm text-neutral-700 leading-relaxed">
            <h2 className="text-lg font-bold text-neutral-900">1. Made-to-Order 3D Products</h2>
            <p>
              All products on Dearr are manufactured via precision additive 3D printing. Subtle
              layer lines and minor surface variations are natural characteristics of 3D printed
              craftsmanship.
            </p>
          </section>

          <section className="space-y-2 text-sm text-neutral-700 leading-relaxed">
            <h2 className="text-lg font-bold text-neutral-900">2. Pricing, Payments & COD</h2>
            <p>
              Prices are displayed in Indian Rupees (INR). Prepaid orders qualify for free delivery
              above ₹{settings.freeShippingThreshold.toLocaleString("en-IN")}. Cash on Delivery (COD)
              may carry a COD handling fee and is subject to pincode serviceability and order value
              limits up to ₹{settings.codMaxOrderValue.toLocaleString("en-IN")}.
            </p>
          </section>

          <section className="space-y-2 text-sm text-neutral-700 leading-relaxed">
            <h2 className="text-lg font-bold text-neutral-900">3. Shipping & Damaged Items</h2>
            <p>
              If an item arrives damaged in transit, please reach out within 48 hours of delivery
              with unboxing photos so we can inspect and arrange a replacement.
            </p>
          </section>

          <section className="space-y-2 text-sm text-neutral-700 leading-relaxed">
            <h2 className="text-lg font-bold text-neutral-900">4. Support</h2>
            <p>
              Reach our team at{" "}
              <a
                href={`mailto:${settings.supportEmail}`}
                className="underline font-medium text-neutral-900"
              >
                {settings.supportEmail}
              </a>{" "}
              or{" "}
              <a
                href={`tel:${settings.supportPhone.replace(/[^+\d]/g, "")}`}
                className="underline font-medium text-neutral-900"
              >
                {settings.supportPhone}
              </a>{" "}
              ({settings.businessAddress}, {settings.city}, {settings.state}).
            </p>
          </section>

          <div className="pt-4 border-t border-neutral-200 flex gap-4 text-sm font-medium">
            <Link href="/privacy" className="underline text-neutral-700 hover:text-neutral-900">
              Privacy Policy
            </Link>
            <Link href="/about" className="underline text-neutral-700 hover:text-neutral-900">
              About Dearr
            </Link>
          </div>
        </article>
      </main>
      <Footer supportEmail={settings.supportEmail} supportPhone={settings.supportPhone} />
    </div>
  );
}
