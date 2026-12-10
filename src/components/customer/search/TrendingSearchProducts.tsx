"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { TrendingSearchItem, TRENDING_PRODUCTS } from "./search-mock-data";
import { isUploadPath } from "@/lib/product-image";
import ShareProductButton from "@/components/customer/ShareProductButton";

interface TrendingSearchProductsProps {
  products?: Array<TrendingSearchItem & { slug?: string; description?: string | null }>;
  onSelectProduct?: (product: TrendingSearchItem) => void;
}

function resolveSlug(item: TrendingSearchItem & { slug?: string }): string {
  if (item.slug) return item.slug;
  return item.href.replace(/^\/product\//, "").split("?")[0];
}

export function TrendingSearchProducts({
  products = TRENDING_PRODUCTS,
  onSelectProduct,
}: TrendingSearchProductsProps) {
  return (
    <div className="w-full pt-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-4">
        Trending Products
      </h3>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        {products.map((item) => {
          const slug = resolveSlug(item);
          return (
            <div
              key={item.id}
              className="group relative flex flex-col p-3 bg-surface border border-neutral-200 rounded-card hover:border-neutral-300 hover:shadow-card transition-all"
            >
              {/* Aspect Ratio Thumbnail with Local 3D Product Image */}
              <div className="w-full aspect-[4/3] bg-neutral-100 rounded-lg overflow-hidden mb-3 relative border border-neutral-200/60">
                <Link
                  href={item.href}
                  onClick={() => onSelectProduct && onSelectProduct(item)}
                  aria-label={item.title}
                  className="absolute inset-0 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <Image
                    src={item.image}
                    alt={item.title}
                    fill
                    unoptimized={isUploadPath(item.image)}
                    className="object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    sizes="(max-width: 768px) 50vw, 25vw"
                  />
                </Link>

                <div className="absolute top-2 right-2 z-10">
                  <ShareProductButton
                    productName={item.title}
                    productSlug={slug}
                    description={item.description}
                    variant="card-icon"
                  />
                </div>
              </div>

              {/* Category Subtitle */}
              <div className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider mb-1 line-clamp-1">
                {item.category}
              </div>

              {/* Product / Trend Title */}
              <Link
                href={item.href}
                onClick={() => onSelectProduct && onSelectProduct(item)}
                className="text-xs md:text-sm font-semibold text-neutral-900 group-hover:text-primary transition-colors line-clamp-1 mb-1.5 focus-visible:outline-2 focus-visible:outline-primary"
              >
                {item.title}
              </Link>

              {/* Price & Accent CTA */}
              <div className="flex items-center justify-between pt-1 mt-auto border-t border-neutral-100">
                <span className="text-xs font-bold text-neutral-900">
                  ₹{item.price.toLocaleString("en-IN")}
                </span>
                <Link
                  href={item.href}
                  onClick={() => onSelectProduct && onSelectProduct(item)}
                  className="text-[11px] font-semibold text-neutral-700 hover:text-primary transition-colors"
                >
                  {item.ctaText}
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
