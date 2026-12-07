"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Match = { slug: string; name: string };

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
  return <ul aria-label="Matching products" className="divide-y divide-neutral-100">
    {result.items.map(product => <li key={product.slug}><Link href={"/product/" + encodeURIComponent(product.slug)} onClick={onSelect} className="block rounded-lg px-4 py-3 text-sm hover:bg-neutral-100 focus-visible:bg-neutral-100">{product.name}</Link></li>)}
  </ul>;
}
