import {
  CategoryChips,
  ProductGrid,
  Footer,
} from "@/components/customer/home";
import { listCategories, listProducts, type Category, type Product } from "@/lib/server";

import { getStoreSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

/**
 * Dearr V1 Customer Home Page
 * 3D Printing E-Commerce Storefront
 * Connected directly to Hostinger MySQL Catalog APIs.
 * Design Ref: docs/4.DESIGN(1) (1).md §6.1
 * Flow Ref: docs/3.APPFLOW(1).md §3.1
 */
export default async function HomePage() {
  const settings = getStoreSettings();
  let categories: Category[] = [];
  let featuredProducts: Product[] = [];
  let popularProducts: Product[] = [];
  let fetchError: string | null = null;

  try {
    const [cats, featRes, popRes] = await Promise.all([
      listCategories({ isActive: true }),
      listProducts({ isActive: true, isFeatured: true, pageSize: 8 }),
      listProducts({ isActive: true, sort: "newest", pageSize: 8 }),
    ]);
    categories = cats;
    featuredProducts = featRes.products;
    popularProducts = popRes.products;
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Database fetch failed";
    console.error("[Home Page Data Fetch Error]", errorMsg);
    fetchError = "Unable to load latest collections right now. Please try refreshing.";
  }

  const { showAnnouncementBar, announcementEnabled, announcementText } = await settings;
  const announcement = showAnnouncementBar && announcementEnabled && announcementText?.trim();

  return (
    <main id="home-page">
      {announcement && (
        <aside aria-label="Store announcement" className="bg-neutral-900 px-4 py-2 text-center text-sm font-semibold text-white">
          <p className="announcement-message break-words">{announcement}</p>
        </aside>
      )}
      {fetchError && (
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-6">
          <div
            className="rounded-2xl p-4 text-center text-sm font-medium"
            style={{
              background: "#FFF5F5",
              color: "#C53030",
              border: "1px solid #FEB2B2",
            }}
          >
            {fetchError}
          </div>
        </div>
      )}

      {categories.length > 0 && <CategoryChips initialCategories={categories} />}

      {featuredProducts.length > 0 && (
        <ProductGrid
          title="Featured 3D Prints"
          viewAllHref="/shop?featured=true"
          products={featuredProducts}
        />
      )}

      {popularProducts.length > 0 && (
        <ProductGrid
          title="Popular Creations"
          viewAllHref="/shop?sort=popular"
          products={popularProducts}
        />
      )}

      <Footer />
    </main>
  );
}
