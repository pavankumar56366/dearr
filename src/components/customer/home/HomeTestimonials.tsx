"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/customer/Icons";
import { isUploadPath, normalizeImageUrl, DEFAULT_PRODUCT_FALLBACK_IMAGE } from "@/lib/product-image";

export interface TestimonialItem {
  id: string;
  customerName: string;
  rating: number;
  title?: string;
  comment: string;
  productName: string;
  productSlug: string;
  productImage: string;
  verifiedPurchase?: boolean;
}

const FALLBACK_TESTIMONIALS: TestimonialItem[] = [
  {
    id: "rev-dearr-1",
    customerName: "Ananya Sharma",
    rating: 5,
    comment:
      "The 3D print finishing on the Ganesha idol is crisp and smooth. Packaging was extra cushioned and arrived in Bengaluru right on time.",
    productName: "Ganesh Idol",
    productSlug: "",
    productImage: "/product-samples/1.jpeg",
    verifiedPurchase: true,
  },
  {
    id: "rev-dearr-2",
    customerName: "Rohan Mehta",
    rating: 5,
    comment:
      "Ordered custom name keychains for our studio team. Clean dual-color lettering, sturdy rings, and zero sharp edges.",
    productName: "Custom Name Keychain",
    productSlug: "",
    productImage: "/product-samples/2.jpeg",
    verifiedPurchase: true,
  },
  {
    id: "rev-dearr-3",
    customerName: "Priya Nair",
    rating: 5,
    comment:
      "My niece loves the articulated dragon! Every joint glides smoothly right out of the box and the matte PLA+ finish looks premium.",
    productName: "Articulated Crystal Dragon",
    productSlug: "",
    productImage: "/product-samples/3.jpeg",
    verifiedPurchase: true,
  },
  {
    id: "rev-dearr-4",
    customerName: "Siddharth Verma",
    rating: 5,
    comment:
      "Gifted a personalized lithophane moon lamp for my parents' anniversary. The warm glow detail looks unreal in person.",
    productName: "Lithophane Moon Lamp",
    productSlug: "",
    productImage: "/product-samples/4.jpeg",
    verifiedPurchase: true,
  },
  {
    id: "rev-dearr-5",
    customerName: "Kavya Iyer",
    rating: 4,
    comment:
      "Super neat desk organizer that finally keeps my pens and cables tidy. Lightweight yet surprisingly strong eco-friendly material.",
    productName: "Geometric Desk Organizer",
    productSlug: "",
    productImage: "/product-samples/5.jpeg",
    verifiedPurchase: true,
  },
  {
    id: "rev-dearr-6",
    customerName: "Aditya Kulkarni",
    rating: 5,
    comment:
      "Cash on Delivery worked smoothly for Pune and tracking updates were clear at every step. Definitely ordering festive gifts next.",
    productName: "Cute Kitty Curio",
    productSlug: "",
    productImage: "/product-samples/6.jpeg",
    verifiedPurchase: true,
  },
  {
    id: "rev-dearr-7",
    customerName: "Meera Joshi",
    rating: 5,
    comment:
      "Love the custom nameplate craftsmanship—clean typography and rich surface texture that looks hand-sculpted on our entryway door.",
    productName: "Custom Name Plate",
    productSlug: "",
    productImage: "/product-samples/7.jpeg",
    verifiedPurchase: true,
  },
  {
    id: "rev-dearr-8",
    customerName: "Vikram Patel",
    rating: 5,
    comment:
      "Ordered 3 mini collectibles for my setup desk. Fast dispatch from Dearr and every piece passed inspection with zero stringing.",
    productName: "Minimalist Curio Trio",
    productSlug: "",
    productImage: "/product-samples/8.jpeg",
    verifiedPurchase: true,
  },
];

function buildTestimonialFeed(reviews?: TestimonialItem[]): TestimonialItem[] {
  const real = Array.isArray(reviews) ? reviews.filter((r) => r.comment?.trim()) : [];
  if (real.length >= 6) return real;
  const seen = new Set(real.map((r) => r.id));
  return [...real, ...FALLBACK_TESTIMONIALS.filter((f) => !seen.has(f.id))].slice(0, 8);
}

interface HomeTestimonialsProps {
  reviews?: TestimonialItem[];
}

export default function HomeTestimonials({ reviews }: HomeTestimonialsProps) {
  const items = buildTestimonialFeed(reviews);
  const [spotlightIndex, setSpotlightIndex] = useState(1 % items.length);
  const [isPaused, setIsPaused] = useState(false);

  const handleStep = (delta: number) => {
    setSpotlightIndex((prev) => (prev + delta + items.length) % items.length);
  };

  const formattedIndex = `${String(spotlightIndex + 1).padStart(2, "0")}/${String(items.length).padStart(2, "0")}`;

  return (
    <section
      id="customer-testimonials"
      aria-label="Customer Testimonials"
      className="w-full py-12 md:py-16 overflow-hidden border-t border-neutral-200/70"
      style={{ background: "var(--color-canvas)" }}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 mb-8 flex items-end justify-between gap-4">
        <div>
          <h2
            className="text-2xl sm:text-3xl font-extrabold tracking-tight"
            style={{ color: "var(--color-neutral-900)" }}
          >
            Testimonials
          </h2>
          <span
            aria-hidden="true"
            className="mt-2 block h-1 w-20 rounded-full"
            style={{ background: "#00B8C9" }}
          />
          <p className="mt-2 text-xs sm:text-sm text-neutral-500">
            Loved by 3D print collectors and gifting shoppers across India
          </p>
        </div>
        <Link
          href="/shop"
          className="text-xs sm:text-sm font-semibold underline underline-offset-4 text-neutral-700 hover:text-neutral-900 shrink-0"
        >
          Shop Bestsellers
        </Link>
      </div>

      {/* Infinite Horizontal Scroll Track with Edge Fade */}
      <div
        className="dearr-testimonial-viewport relative w-full overflow-hidden pb-10"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 sm:w-16 bg-gradient-to-r from-[#FFFDF8] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 sm:w-16 bg-gradient-to-l from-[#FFFDF8] to-transparent"
        />

        <div
          className="dearr-testimonial-track gap-6 px-3"
          style={{
            animationPlayState: isPaused ? "paused" : "running",
          }}
        >
          {[0, 1].map((copyIdx) =>
            items.map((item, idx) => {
              const isSpotlight = idx === spotlightIndex;
              const imgSrc = normalizeImageUrl(item.productImage, DEFAULT_PRODUCT_FALLBACK_IMAGE);

              return (
                <article
                  key={`${copyIdx}-${item.id}`}
                  aria-hidden={copyIdx === 1}
                  onMouseEnter={() => setSpotlightIndex(idx)}
                  onFocus={() => setSpotlightIndex(idx)}
                  className={`relative w-[265px] sm:w-[300px] shrink-0 rounded-xl px-6 pt-7 pb-11 text-center transition-all duration-300 ${
                    isSpotlight
                      ? "bg-white -translate-y-1.5 shadow-[0_14px_34px_rgba(32,33,36,0.12)] border border-neutral-100"
                      : "bg-[#F4F4F4] border border-neutral-200/70 hover:bg-white hover:shadow-md"
                  }`}
                >
                  {/* Customer Name */}
                  <h3 className="text-[15px] font-semibold text-neutral-800 truncate">
                    {item.customerName}
                  </h3>

                  {/* 5-Star Rating Row */}
                  <div
                    className="mt-2 flex items-center justify-center gap-1"
                    aria-label={`${item.rating} out of 5 stars`}
                  >
                    {[1, 2, 3, 4, 5].map((star) => (
                      <svg
                        key={star}
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        fill={star <= item.rating ? "#F5B301" : "none"}
                        stroke={star <= item.rating ? "#F5B301" : "#D4D4D4"}
                        strokeWidth="1.8"
                      >
                        <path d="M12 2.5l2.9 5.88 6.49.94-4.7 4.58 1.11 6.46L12 17.3l-5.8 3.06 1.11-6.46-4.7-4.58 6.49-.94L12 2.5z" />
                      </svg>
                    ))}
                  </div>

                  {/* Bold Accent Quote Mark */}
                  <div
                    aria-hidden="true"
                    className="mt-3 text-3xl font-serif font-black leading-none select-none"
                    style={{ color: "#00B8C9" }}
                  >
                    &ldquo;
                  </div>

                  {/* Review Comment */}
                  <p className="mt-1.5 text-[13px] leading-relaxed text-neutral-500 line-clamp-3 min-h-[3.9em]">
                    {item.comment}
                  </p>

                  {/* Product Context */}
                  <div className="mt-2">
                    {item.productSlug ? (
                      <Link
                        href={`/product/${encodeURIComponent(item.productSlug)}`}
                        tabIndex={copyIdx === 1 ? -1 : undefined}
                        className="text-[11px] font-medium text-neutral-600 underline decoration-neutral-300 hover:text-neutral-900"
                      >
                        {item.productName}
                      </Link>
                    ) : (
                      <span className="text-[11px] font-medium text-neutral-500">
                        {item.productName}
                      </span>
                    )}
                  </div>

                  {/* Overlapping Circular Avatar */}
                  <div
                    className={`absolute -bottom-7 left-1/2 -translate-x-1/2 w-14 h-14 rounded-full overflow-hidden shadow-md ring-4 transition-all duration-300 bg-white ${
                      isSpotlight ? "ring-[#00B8C9] scale-105" : "ring-white"
                    }`}
                  >
                    <Image
                      src={imgSrc}
                      alt={item.productName}
                      fill
                      unoptimized={isUploadPath(imgSrc)}
                      sizes="56px"
                      className="object-cover"
                    />
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>

      {/* Carousel Stepper Counter (matching 02/08 control) */}
      <div className="flex items-center justify-center gap-4 text-sm font-semibold text-neutral-700">
        <button
          type="button"
          onClick={() => handleStep(-1)}
          aria-label="Previous testimonial"
          className="w-8 h-8 rounded-full flex items-center justify-center text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer"
        >
          <ChevronLeftIcon size={16} />
        </button>
        <span className="tabular-nums tracking-wider text-xs sm:text-sm text-neutral-800">
          {formattedIndex}
        </span>
        <button
          type="button"
          onClick={() => handleStep(1)}
          aria-label="Next testimonial"
          className="w-8 h-8 rounded-full flex items-center justify-center text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer"
        >
          <ChevronRightIcon size={16} />
        </button>
      </div>
    </section>
  );
}
