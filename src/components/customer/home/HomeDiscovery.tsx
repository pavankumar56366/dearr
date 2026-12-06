"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SearchIcon } from "../Icons";
import { isUploadPath } from "@/lib/product-image";

export interface CollectionSlide {
  title: string;
  image: string;
  href: string;
  caption: string;
}

export function CollectionHero({ slides }: { slides: CollectionSlide[] }) {
  const rail = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  if (!slides.length) return null;
  return (
    <section
      aria-label="Featured collections"
      className="relative overflow-hidden rounded-2xl bg-[#e8eddf]"
    >
      <div
        ref={rail}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
        onScroll={(event) => {
          const el = event.currentTarget;
          setActive(Math.round(el.scrollLeft / el.clientWidth));
        }}
      >
        {slides.map((slide, i) => (
          <div
            key={slide.href}
            className="grid w-full shrink-0 snap-start grid-cols-2 items-center gap-3 p-4 pb-7 sm:p-7 sm:pb-10"
          >
            <div>
              <p className="mb-1 text-xs font-medium text-[#476044]">
                {slide.caption}
              </p>
              <h2 className="text-xl font-bold leading-tight text-[#233522] sm:text-4xl">
                {slide.title}
              </h2>
              <Link
                href={slide.href}
                className="mt-3 inline-block rounded-lg bg-[#30482e] px-4 py-2 text-xs font-semibold text-white! sm:text-sm"
              >
                Shop now
              </Link>
            </div>
            <Link
              href={slide.href}
              aria-label={slide.title}
              className="relative aspect-square max-h-64 overflow-hidden rounded-xl"
            >
              <Image
                src={slide.image}
                alt={slide.title}
                fill
                sizes="(min-width: 768px) 480px, 44vw"
                unoptimized={isUploadPath(slide.image)}
                priority={i === 0}
                className="object-cover"
              />
            </Link>
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="absolute inset-x-0 bottom-0 flex justify-center">
          {slides.map((slide, i) => (
            <button
              key={slide.href}
              type="button"
              aria-label={`Show ${slide.title}`}
              aria-pressed={active === i}
              className="grid size-6 place-items-center"
              onClick={() =>
                rail.current?.scrollTo({
                  left: i * rail.current.clientWidth,
                  behavior: window.matchMedia(
                    "(prefers-reduced-motion: reduce)",
                  ).matches
                    ? "instant"
                    : "smooth",
                })
              }
            >
              <span
                className={`size-1.5 rounded-full ${active === i ? "bg-[#30482e]" : "bg-[#a7b49e]"}`}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function HomeSearch({
  categories,
}: {
  categories: { name: string; slug: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const loadRecent = () => {
    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem("dearr.home.searches") || "[]",
      );
      if (Array.isArray(stored))
        setRecent(
          stored.filter((item) => typeof item === "string").slice(0, 5),
        );
    } catch {
      /* Storage is optional. */
    }
  };
  return (
    <form
      action="/shop"
      role="search"
      className="rounded-xl border border-neutral-200 bg-white px-3"
      onSubmit={(event) => {
        const term = String(
          new FormData(event.currentTarget).get("q") ?? "",
        ).trim();
        if (term)
          try {
            localStorage.setItem(
              "dearr.home.searches",
              JSON.stringify(
                [term, ...recent.filter((item) => item !== term)].slice(0, 5),
              ),
            );
          } catch {
            /* Continue to search. */
          }
      }}
    >
      <div className="flex h-11 items-center gap-2">
        <button aria-label="Search products" type="submit" className="p-1">
          <SearchIcon size={18} />
        </button>
        <input
          aria-label="Search the catalog"
          name="q"
          type="search"
          list="dearr-recent"
          onFocus={loadRecent}
          className="min-w-0 flex-1 text-sm"
          placeholder="Search lamps, keychains, idols…"
        />
        <datalist id="dearr-recent">
          {recent.map((term) => (
            <option key={term} value={term} />
          ))}
        </datalist>
        <button
          aria-label="Search filters"
          aria-expanded={open}
          type="button"
          onClick={() => setOpen(!open)}
          className="p-2"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            aria-hidden="true"
          >
            <path d="M3 7h8m4 0h6M3 17h3m4 0h11" />
            <circle cx="13" cy="7" r="2" />
            <circle cx="8" cy="17" r="2" />
          </svg>
        </button>
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 py-2 text-sm">
          <select name="cat" aria-label="Category" className="min-w-0 flex-1">
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-lg bg-neutral-900 px-3 py-2 text-white"
          >
            Apply
          </button>
        </div>
      )}
    </form>
  );
}

export interface HomeOffer {
  title: string;
  caption: string;
  href: string;
  ends: number | null;
}

export function CollectionOffer({
  offer,
  fallback,
}: {
  offer: HomeOffer | null;
  fallback: HomeOffer;
}) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!offer?.ends) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (time >= offer.ends!) window.clearInterval(timer);
    };
    const timer = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(timer);
  }, [offer?.ends]);
  const expired = offer?.ends && now !== null && now >= offer.ends;
  const item = (!expired && offer) || fallback;
  const seconds =
    item.ends && now !== null
      ? Math.max(0, Math.ceil((item.ends - now) / 1000))
      : 0;
  return (
    <aside className="flex items-center justify-between gap-3 rounded-xl border border-[#d7ddce] bg-[#f3f5ed] px-4 py-3">
      <div>
        <p className="text-xs text-neutral-600">{item.caption}</p>
        <h2 className="text-base font-bold sm:text-xl">{item.title}</h2>
      </div>
      <div className="shrink-0 text-center">
        <Link
          href={item.href}
          className="inline-block rounded-lg bg-[#30482e] px-3 py-2 text-xs font-semibold text-white!"
        >
          {item === fallback ? "Explore" : "Shop offer"}
        </Link>
        {seconds > 0 && (
          <p className="mt-1 text-xs tabular-nums">
            {Math.floor(seconds / 3600)}h {Math.floor(seconds / 60) % 60}m{" "}
            {seconds % 60}s
          </p>
        )}
      </div>
    </aside>
  );
}
