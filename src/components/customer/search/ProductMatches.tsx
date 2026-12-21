"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ShareProductButton from "@/components/customer/ShareProductButton";
import { ProductRatingBadge } from "@/components/customer/reviews";

type Match = {
  id?: string;
  slug: string;
  name: string;
  description?: string | null;
  price?: number;
  ratingSummary?: { averageRating: number; reviewCount: number } | null;
};

export function ProductMatches({ query, onSelect }: { query: string; onSelect?: () => void }) {
  const [result, setResult] = useState<{ term: string; items: Match[]; error?: boolean }>();
  const term = query.trim();
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/products?q=" + encodeURIComponent(term) + "&pageSize=8", { signal: controller.signal });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!Array.isArray(data.products)) throw new Error();
        if (!controller.signal.aborted) setResult({ term, items: data.products });
      } catch {
        if (!controller.signal.aborted) setResult({ term, items: [], error: true });
      }
    }, 160);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term]);
  if (result?.term !== term || !result.items.length) {
    const message = result?.term !== term ? "Searching…" : result.error ? "Search is unavailable. Please try again." : "No matching products.";
    return <p role="status" className="px-4 py-3 text-sm text-neutral-600">{message}</p>;
  }
  return (
    <ul aria-label="Matching products" className="divide-y divide-neutral-100">
      {result.items.map((product) => (
        <li
          key={product.slug}
          className="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-neutral-100/80 transition-colors rounded-lg"
        >
          <Link
            href={"/product/" + encodeURIComponent(product.slug)}
            onClick={onSelect}
            className="min-w-0 flex-1 rounded-lg px-1 py-1.5 text-sm font-medium text-neutral-900 focus-visible:outline-2 focus-visible:outline-primary flex items-center justify-between gap-3"
          >
            <span className="truncate flex items-center gap-2 min-w-0">
              <span className="truncate">{product.name}</span>
              {product.ratingSummary && product.ratingSummary.reviewCount > 0 && (
                <ProductRatingBadge
                  averageRating={product.ratingSummary.averageRating}
                  reviewCount={product.ratingSummary.reviewCount}
                  compact
                />
              )}
            </span>
            {typeof product.price === "number" && (
              <span className="text-xs font-bold text-neutral-600 shrink-0">
                ₹{Number(product.price).toLocaleString("en-IN")}
              </span>
            )}
          </Link>
          <ShareProductButton
            productName={product.name}
            productSlug={product.slug}
            description={product.description}
            variant="inline-icon"
          />
        </li>
      ))}
    </ul>
  );
}
