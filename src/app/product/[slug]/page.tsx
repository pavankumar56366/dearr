import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findProductBySlug, getRelatedProducts, type Product } from "@/lib/server";
import {
  BRAND_OG_FALLBACK_HEIGHT,
  BRAND_OG_FALLBACK_PATH,
  BRAND_OG_FALLBACK_WIDTH,
  buildProductShareDescription,
  getCanonicalProductUrl,
  toProductionHttpsAssetUrl,
} from "@/lib/site";
import {
  ProductDetailsClient,
  ProductNotFound,
} from "@/components/customer/product";

export const dynamic = "force-dynamic";

interface ProductPageProps {
  params: Promise<{
    slug: string;
  }>;
}

/**
 * Deduplicated per-request product fetch across generateMetadata and ProductPage component.
 */
const getCachedProduct = cache(async (slug: string) => {
  return findProductBySlug(slug, false);
});

/**
 * Dynamic metadata generation for SEO and social sharing.
 * Queries actual active product from Hostinger MySQL (memoized per-request).
 */
export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const cleanSlug = slug?.trim().toLowerCase();
  const fallbackOgImageUrl = toProductionHttpsAssetUrl(BRAND_OG_FALLBACK_PATH);

  try {
    const product = await getCachedProduct(cleanSlug);

    if (!product || !product.isActive) {
      return {
        title: "Product Not Found — Dearr | 3D Printed Products",
        description: "The requested 3D printed product could not be found.",
        openGraph: {
          title: "Product Not Found — Dearr",
          description: "Discover adorable 3D-printed gifts and collectibles from Dearr.",
          siteName: "Dearr",
          type: "website",
          images: [
            {
              url: fallbackOgImageUrl,
              width: BRAND_OG_FALLBACK_WIDTH,
              height: BRAND_OG_FALLBACK_HEIGHT,
              alt: "Dearr — 3D Printed Gifts & Collectibles",
            },
          ],
        },
        twitter: {
          card: "summary_large_image",
          title: "Product Not Found — Dearr",
          description: "Discover adorable 3D-printed gifts and collectibles from Dearr.",
          images: [fallbackOgImageUrl],
        },
      };
    }

    const activeColorImg =
      product.hasColors && Array.isArray(product.colors)
        ? product.colors.find((c) => c.isActive && c.primaryImage)?.primaryImage
        : null;
    const sharedImg = product.images?.find((img) => !img.colorId);
    const rawFirstImage =
      activeColorImg ||
      sharedImg?.url ||
      sharedImg?.storagePath ||
      product.images?.[0]?.url ||
      product.images?.[0]?.storagePath ||
      null;
    const canonicalUrl = getCanonicalProductUrl(product.slug);
    const ogImageUrl = toProductionHttpsAssetUrl(rawFirstImage, BRAND_OG_FALLBACK_PATH);
    const usingBrandFallback = ogImageUrl === fallbackOgImageUrl;
    const ogTitle = `${product.name} — Dearr`;
    const ogDescription = buildProductShareDescription(product.description, 155);

    return {
      title: `${product.name} — Dearr | 3D Printed Products`,
      description: ogDescription,
      alternates: {
        canonical: canonicalUrl,
      },
      openGraph: {
        title: ogTitle,
        description: ogDescription,
        url: canonicalUrl,
        siteName: "Dearr",
        type: "website",
        images: [
          {
            url: ogImageUrl,
            width: usingBrandFallback ? BRAND_OG_FALLBACK_WIDTH : 800,
            height: usingBrandFallback ? BRAND_OG_FALLBACK_HEIGHT : 800,
            alt: `${product.name} — Precision 3D Printed by Dearr`,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: ogTitle,
        description: ogDescription,
        images: [ogImageUrl],
      },
    };
  } catch (err) {
    console.error("[Product Metadata Fetch Error]", err);
    return {
      title: "Dearr | 3D Printed Products",
      description: "Discover adorable 3D-printed gifts and collectibles from Dearr.",
      openGraph: {
        title: "Dearr — 3D Printed Products",
        description: "Discover adorable 3D-printed gifts and collectibles from Dearr.",
        siteName: "Dearr",
        type: "website",
        images: [
          {
            url: fallbackOgImageUrl,
            width: BRAND_OG_FALLBACK_WIDTH,
            height: BRAND_OG_FALLBACK_HEIGHT,
            alt: "Dearr — Love Collects. We Deliver.",
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: "Dearr — 3D Printed Products",
        description: "Discover adorable 3D-printed gifts and collectibles from Dearr.",
        images: [fallbackOgImageUrl],
      },
    };
  }
}

/**
 * Product Details Page
 * Route: /product/[slug]
 *
 * Connects directly to Hostinger MySQL via getCachedProduct and getRelatedProducts.
 */
export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const cleanSlug = slug?.trim().toLowerCase();

  let product: Product | null = null;
  let relatedProducts: Product[] = [];
  let lookupFailed = false;

  try {
    product = await getCachedProduct(cleanSlug);

    if (product && product.isActive) {
      // Single query for related products in same category/catalog
      relatedProducts = await getRelatedProducts(product.id, product.categoryId, 4);
    }
  } catch (err: unknown) {
    lookupFailed = !product;
    console.error("[Product Page Server Error]", err);
  }

  // The lookup succeeded and there is no sellable product at this slug:
  // render not-found.tsx, which makes Next.js add <meta name="robots"
  // content="noindex"> so search engines drop the URL. (The HTTP status stays
  // 200 because the root loading.tsx starts streaming before this runs.)
  // If the database lookup itself failed, keep the soft message instead so a
  // temporary outage never marks live products as permanently gone.
  if (!lookupFailed && (!product || !product.isActive)) {
    notFound();
  }

  if (!product || !product.isActive) {
    return <ProductNotFound slug={cleanSlug} />;
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        </div>
      }
    >
      <ProductDetailsClient
        initialProduct={product}
        initialRelatedProducts={relatedProducts}
        slug={cleanSlug}
      />
    </Suspense>
  );
}
