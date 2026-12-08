import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getAgentCatalogSnapshot } from "@/lib/server/agent-catalog";
import { resolveRequestOrigin } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const reqHeaders = await headers();
  const origin = resolveRequestOrigin(reqHeaders);
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${origin}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${origin}/shop`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${origin}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${origin}/how-it-works`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${origin}/contact`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${origin}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${origin}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];

  const { categories, products } = await getAgentCatalogSnapshot(500);

  const categoryRoutes: MetadataRoute.Sitemap = categories.map((cat) => ({
    url: `${origin}/shop?category=${encodeURIComponent(cat.slug)}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.75,
  }));

  const productRoutes: MetadataRoute.Sitemap = products.map((product) => ({
    url: `${origin}/product/${encodeURIComponent(product.slug)}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  return [...staticRoutes, ...categoryRoutes, ...productRoutes];
}
