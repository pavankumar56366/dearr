import Link from "next/link";
import Image from "next/image";

/**
 * Footer — Site-wide customer footer.
 * Design Ref: docs/4.DESIGN(1) (1).md §6.1 (Footer)
 *
 * Shows brand identity, navigation links, and legal info.
 * Mobile-friendly vertical stack, desktop horizontal grid.
 */
interface FooterProps {
  supportEmail?: string;
  supportPhone?: string;
}

export default function Footer({
  supportEmail = "support@dearr.in",
  supportPhone = "+91 98201 54321",
}: FooterProps = {}) {
  const cleanPhoneHref = supportPhone.replace(/[^+\d]/g, "");
  return (
    <footer
      id="site-footer"
      className="w-full"
      style={{
        background: "var(--color-neutral-900)",
        color: "rgba(255, 255, 255, 0.7)",
      }}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 md:py-14">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-8">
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
          <nav aria-label="Footer Navigation" className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/shop" className="text-sm text-neutral-300 hover:text-white transition-colors">
              Shop
            </Link>
            <Link href="/about" className="text-sm text-neutral-300 hover:text-white transition-colors">
              About Us
            </Link>
            <Link href="/how-it-works" className="text-sm text-neutral-300 hover:text-white transition-colors">
              How It Works
            </Link>
            <Link href="/contact" className="text-sm text-neutral-300 hover:text-white transition-colors">
              Contact Us
            </Link>
            <a
              href={`mailto:${supportEmail}`}
              className="text-sm text-neutral-300 hover:text-white transition-colors"
            >
              {supportEmail}
            </a>
            <a
              href={`tel:${cleanPhoneHref}`}
              className="text-sm text-neutral-300 hover:text-white transition-colors"
            >
              {supportPhone}
            </a>
          </nav>
          <a
            href="https://www.instagram.com/dearr.in_?utm_source=ig_web_button_share_sheet&stkn=ZDNlZDc0MzIxNw=="
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-300 hover:text-white transition-colors group"
            aria-label="Follow Dearr on Instagram (opens in new tab)"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-neutral-400 group-hover:text-pink-400 transition-colors shrink-0"
            >
              <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
              <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
              <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
            </svg>
            <span>Follow @dearr.in_</span>
          </a>
        </div>

        {/* Bottom Bar */}
        <div
          className="mt-10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs"
          style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }}
        >
          <p style={{ color: "rgba(255,255,255,0.4)" }}>
            © {new Date().getFullYear()} Dearr. All rights reserved.
          </p>
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:text-white transition-colors" style={{ color: "rgba(255,255,255,0.4)" }}>
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-white transition-colors" style={{ color: "rgba(255,255,255,0.4)" }}>
              Terms
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
