import Image from "next/image";
import Link from "next/link";

/**
 * HomeBanner — brand hero banner shown first on the home page.
 *
 * The artwork (public/brand/banner.jpeg, 1376×768) already contains the
 * headline, copy and an "Explore collections" button, so the whole banner is
 * one link to the catalog. A transparent hotspot sits exactly over the painted
 * button to give it hover/focus feedback and a periodic shimmer.
 *
 * Motion is CSS-only (see `.home-banner*` in globals.css) and is disabled for
 * users who prefer reduced motion.
 */

// Painted button position inside the 1376×768 artwork, as percentages.
const BUTTON_BOX = {
  left: "5.45%",
  top: "68.1%",
  width: "23.7%",
  height: "8.2%",
};

// Extra twinkles placed in empty areas of the artwork (percent of width/height).
const SPARKLES = [
  { left: "44.5%", top: "21%", size: "clamp(8px, 1.4vw, 18px)", color: "#b9a7e8", delay: "0s" },
  { left: "36.5%", top: "61%", size: "clamp(6px, 1vw, 13px)", color: "#f2a07b", delay: "1.1s" },
  { left: "97%", top: "38%", size: "clamp(7px, 1.2vw, 15px)", color: "#8fd3cf", delay: "2.2s" },
  { left: "60.5%", top: "8%", size: "clamp(6px, 1vw, 12px)", color: "#f6c35b", delay: "0.6s" },
];

export default function HomeBanner() {
  return (
    <section aria-label="Dearr collections" className="home-banner-section">
      <Link
        href="/shop"
        aria-label="Explore collections — a little world of things you'll love"
        className="home-banner group relative block aspect-[1376/768] w-full overflow-hidden rounded-2xl bg-[#fdf3ea] shadow-[0_10px_30px_-12px_rgba(91,58,41,0.35)] outline-none focus-visible:ring-4 focus-visible:ring-[#ee6b6e]/60 sm:rounded-3xl"
      >
        <Image
          src="/brand/banner.jpeg"
          alt="Dearr — A little world of things you'll love. Discover cute collectibles, beautiful creations and little things that make you smile."
          fill
          priority
          sizes="(min-width: 1152px) 1104px, calc(100vw - 24px)"
          className="home-banner-image object-cover"
        />

        {SPARKLES.map((sparkle) => (
          <span
            key={sparkle.left + sparkle.top}
            aria-hidden="true"
            className="home-banner-sparkle"
            style={{
              left: sparkle.left,
              top: sparkle.top,
              width: sparkle.size,
              height: sparkle.size,
              color: sparkle.color,
              animationDelay: sparkle.delay,
            }}
          />
        ))}

        {/* Hotspot over the painted "Explore collections" button. */}
        <span
          aria-hidden="true"
          className="home-banner-cta absolute rounded-full"
          style={BUTTON_BOX}
        />
      </Link>
    </section>
  );
}
