import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/customer/home";
import { DEFAULT_ADMIN_SETTINGS } from "@/lib/admin-settings";
import { getStoreSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About Us — Dearr | 3D Printed Products in India",
  description:
    "Learn about Dearr — an Indian precision 3D printing studio crafting spiritual idols, articulated toys, custom keychains, desk organizers, and lithophane lamps using eco-friendly PLA+.",
  alternates: {
    canonical: "/about",
  },
};

export default async function AboutPage() {
  let settings = DEFAULT_ADMIN_SETTINGS;
  try {
    settings = await getStoreSettings();
  } catch {
    // Use default settings when DB is unavailable
  }

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-neutral-900 flex flex-col">
      <main className="flex-1">
        <section className="py-14 md:py-20 px-4 sm:px-6 lg:px-8 border-b border-neutral-200/80">
          <div className="max-w-4xl mx-auto text-center">
            <span className="inline-block px-4 py-1.5 rounded-full bg-primary/20 text-neutral-900 text-xs font-bold uppercase tracking-wider mb-4">
              About {settings.storeName}
            </span>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-neutral-900 leading-tight">
              {settings.tagline}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-neutral-600 max-w-2xl mx-auto leading-relaxed">
              Dearr is an Indian 3D printing studio creating thoughtful everyday collectibles,
              spiritual idols, articulated fidget toys, custom keychains, desk organizers, and
              personalized lithophane lamps — printed in small batches with eco-friendly PLA+ and
              delivered pan-India.
            </p>
          </div>
        </section>

        <section className="py-14 px-4 sm:px-6 lg:px-8">
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-3xl bg-white p-7 border border-neutral-200/80">
              <h2 className="text-lg font-bold text-neutral-900 mb-2">Precision Craftsmanship</h2>
              <p className="text-sm text-neutral-600 leading-relaxed">
                Every product is engineered and printed at 0.12mm–0.20mm layer precision, then
                hand-inspected for clean finishes and smooth interlocking articulation.
              </p>
            </div>
            <div className="rounded-3xl bg-white p-7 border border-neutral-200/80">
              <h2 className="text-lg font-bold text-neutral-900 mb-2">Sustainable Materials</h2>
              <p className="text-sm text-neutral-600 leading-relaxed">
                We print primarily with plant-derived PLA+ filament that is durable, lightweight,
                non-toxic, and safe for homes, desks, and gifting.
              </p>
            </div>
            <div className="rounded-3xl bg-white p-7 border border-neutral-200/80">
              <h2 className="text-lg font-bold text-neutral-900 mb-2">Pan-India Delivery</h2>
              <p className="text-sm text-neutral-600 leading-relaxed">
                Orders ship safely across India from {settings.city}, {settings.state} with prepaid
                and Cash on Delivery options and free prepaid shipping on orders above ₹
                {settings.freeShippingThreshold.toLocaleString("en-IN")}.
              </p>
            </div>
          </div>

          <div className="max-w-5xl mx-auto mt-10 rounded-3xl bg-white p-7 md:p-9 border border-neutral-200/80">
            <h2 className="text-xl font-bold text-neutral-900 mb-3">Studio & Support Details</h2>
            <p className="text-sm text-neutral-600 leading-relaxed">
              <strong>Location:</strong> {settings.businessAddress}, {settings.city},{" "}
              {settings.state} — {settings.postalCode}, India
            </p>
            <p className="mt-2 text-sm text-neutral-600">
              <strong>Email:</strong>{" "}
              <a
                href={`mailto:${settings.supportEmail}`}
                className="underline hover:text-neutral-900"
              >
                {settings.supportEmail}
              </a>
            </p>
            <p className="mt-2 text-sm text-neutral-600">
              <strong>Phone:</strong>{" "}
              <a
                href={`tel:${settings.supportPhone.replace(/[^+\d]/g, "")}`}
                className="underline hover:text-neutral-900"
              >
                {settings.supportPhone}
              </a>
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/shop"
                className="inline-flex items-center justify-center rounded-2xl bg-neutral-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 transition-colors"
              >
                Explore Products
              </Link>
              <Link
                href="/how-it-works"
                className="inline-flex items-center justify-center rounded-2xl border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-900 hover:bg-neutral-50 transition-colors"
              >
                How It Works
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center justify-center rounded-2xl border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-900 hover:bg-neutral-50 transition-colors"
              >
                Contact Us
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer supportEmail={settings.supportEmail} supportPhone={settings.supportPhone} />
    </div>
  );
}
