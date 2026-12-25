import Link from "next/link";
import Image from "next/image";
import { MailIcon, PhoneIcon } from "@/components/customer/Icons";

/**
 * Footer — Site-wide customer footer.
 * Design Ref: docs/4.DESIGN(1) (1).md §6.1 (Footer)
 *
 * Shows brand identity, structured navigation links, direct contact links,
 * and legal info with clean mobile-first alignment and touch targets.
 */
interface FooterProps {
  supportEmail?: string;
  supportPhone?: string;
}

export default function Footer({
  supportEmail = "support@dearr.in",
  supportPhone = "+91 93912 63354",
}: FooterProps = {}) {
  const cleanPhoneHref = supportPhone.replace(/[^+\d]/g, "");
  return (
    <footer
      id="site-footer"
      className="w-full pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-0"
      style={{
        background: "var(--color-neutral-900)",
        color: "rgba(255, 255, 255, 0.78)",
      }}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-10 pb-8 md:py-14">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12 md:gap-10">
          {/* Brand Identity & Social */}
          <div className="md:col-span-5 flex flex-col items-start gap-4">
            <Link
              href="/"
              className="inline-flex items-center px-3.5 py-1.5 rounded-xl transition-transform hover:scale-105"
              style={{
                background: "var(--color-canvas)",
                boxShadow: "0 2px 8px rgba(0, 0, 0, 0.25)",
              }}
              aria-label="Dearr Home"
            >
              <Image
                src="/brand/dearr-logo.png"
                alt="Dearr - Love Collects. We Deliver."
                width={120}
                height={34}
                className="h-7 w-auto object-contain"
                style={{ width: "auto" }}
                priority={false}
              />
            </Link>

            <p className="text-xs sm:text-sm leading-relaxed text-neutral-400 max-w-xs">
              Precision 3D printed idols, bespoke gifts, and decor delivered across India.
            </p>

            <a
              href="https://www.instagram.com/dearr.in_?utm_source=ig_web_button_share_sheet&stkn=ZDNlZDc0MzIxNw=="
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-neutral-200 hover:border-white/30 hover:bg-white/10 hover:text-white transition-colors group"
              aria-label="Follow Dearr on Instagram (opens in new tab)"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-neutral-300 group-hover:text-pink-400 transition-colors shrink-0"
              >
                <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
              </svg>
              <span>Follow @dearr.in_</span>
            </a>
          </div>

          {/* Navigation & Direct Contact Columns */}
          <div className="md:col-span-7 grid grid-cols-1 gap-7 sm:grid-cols-2 sm:gap-8">
            <div>
              <h2 className="mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                Explore
              </h2>
              <nav
                aria-label="Footer Navigation"
                className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-1"
              >
                <Link
                  href="/shop"
                  className="inline-flex min-h-[38px] items-center text-sm text-neutral-300 hover:text-white transition-colors"
                >
                  Shop
                </Link>
                <Link
                  href="/about"
                  className="inline-flex min-h-[38px] items-center text-sm text-neutral-300 hover:text-white transition-colors"
                >
                  About Us
                </Link>
                <Link
                  href="/how-it-works"
                  className="inline-flex min-h-[38px] items-center text-sm text-neutral-300 hover:text-white transition-colors"
                >
                  How It Works
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex min-h-[38px] items-center text-sm text-neutral-300 hover:text-white transition-colors"
                >
                  Contact Us
                </Link>
              </nav>
            </div>

            <div>
              <h2 className="mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                Support
              </h2>
              <div className="flex flex-col items-start gap-1">
                <a
                  href={`mailto:${supportEmail}`}
                  className="inline-flex min-h-[38px] items-center gap-2.5 text-sm text-neutral-300 hover:text-white transition-colors break-all"
                >
                  <MailIcon size={16} className="shrink-0 text-neutral-400" />
                  <span>{supportEmail}</span>
                </a>
                <a
                  href={`tel:${cleanPhoneHref}`}
                  className="inline-flex min-h-[38px] items-center gap-2.5 text-sm text-neutral-300 hover:text-white transition-colors whitespace-nowrap"
                >
                  <PhoneIcon size={16} className="shrink-0 text-neutral-400" />
                  <span>{supportPhone}</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div
          className="mt-8 pt-6 flex flex-col items-center text-center sm:flex-row sm:justify-between gap-3 text-xs"
          style={{ borderTop: "1px solid rgba(255,255,255,0.12)" }}
        >
          <p className="text-neutral-400">
            © {new Date().getFullYear()} Dearr. All rights reserved.
          </p>
          <div className="flex items-center gap-5">
            <Link
              href="/privacy"
              className="inline-flex min-h-[36px] items-center px-1 text-neutral-400 hover:text-white transition-colors"
            >
              Privacy
            </Link>
            <Link
              href="/terms"
              className="inline-flex min-h-[36px] items-center px-1 text-neutral-400 hover:text-white transition-colors"
            >
              Terms
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
