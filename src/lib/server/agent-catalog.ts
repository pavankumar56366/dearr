import "server-only";
import { SAMPLE_CATEGORIES, SAMPLE_PRODUCTS } from "@/data/sample-products";
import { DEFAULT_ADMIN_SETTINGS, type AdminSettings } from "@/lib/admin-settings";
import { listCategories, listProducts, findProductBySlug } from "@/lib/server";
import { getStoreSettings } from "@/lib/server/settings";

export interface AgentCategorySummary {
  name: string;
  slug: string;
  description: string;
  productCount: number;
}

export interface AgentProductSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  categoryName: string;
  categorySlug: string;
  stockQuantity: number;
  inStock: boolean;
  imageUrl?: string | null;
}

export interface AgentCatalogSnapshot {
  settings: AdminSettings;
  categories: AgentCategorySummary[];
  products: AgentProductSummary[];
}

export async function getSafeStoreSettings(): Promise<AdminSettings> {
  try {
    return await getStoreSettings();
  } catch {
    return DEFAULT_ADMIN_SETTINGS;
  }
}

export async function getAgentCatalogSnapshot(maxProducts = 200): Promise<AgentCatalogSnapshot> {
  const settings = await getSafeStoreSettings();

  let categories: AgentCategorySummary[] = [];
  let products: AgentProductSummary[] = [];

  try {
    const [dbCategories, dbProducts] = await Promise.all([
      listCategories({ isActive: true }),
      listProducts({ isActive: true, page: 1, pageSize: maxProducts, sort: "featured" }),
    ]);

    if (dbCategories.length > 0) {
      categories = dbCategories.map((c) => ({
        name: c.name,
        slug: c.slug,
        description: c.description || "",
        productCount: c.productCount ?? 0,
      }));
    }

    if (dbProducts.products.length > 0) {
      products = dbProducts.products.map((p) => {
        const availableVariantsStock = Array.isArray(p.variants) && p.variants.length > 0
          ? p.variants.reduce((sum, v) => sum + (v.isActive ? v.stockQuantity : 0), 0)
          : p.stockQuantity;
        const primaryImage =
          Array.isArray(p.images) && p.images.length > 0
            ? typeof p.images[0] === "string"
              ? p.images[0]
              : p.images[0]?.url || null
            : null;
        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          description: p.description || "",
          price: Number(p.price) || 0,
          compareAtPrice: p.compareAtPrice != null ? Number(p.compareAtPrice) : null,
          categoryName: p.category?.name || "3D Printed Products",
          categorySlug: p.category?.slug || "all",
          stockQuantity: availableVariantsStock,
          inStock: availableVariantsStock > 0,
          imageUrl: primaryImage,
        };
      });
    }
  } catch {
    // Graceful fallback below when DB is unavailable
  }

  if (categories.length === 0) {
    categories = SAMPLE_CATEGORIES.map((c) => ({
      name: c.name,
      slug: c.slug,
      description: c.description,
      productCount: c.productCount,
    }));
  }

  if (products.length === 0) {
    products = SAMPLE_PRODUCTS.filter((p) => p.isActive)
      .slice(0, maxProducts)
      .map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        description: p.description,
        price: p.price,
        compareAtPrice: p.compareAtPrice,
        categoryName: p.category,
        categorySlug: p.categorySlug,
        stockQuantity: p.stockQuantity,
        inStock: p.stockQuantity > 0,
        imageUrl: p.image || null,
      }));
  }

  return { settings, categories, products };
}

export async function getAgentProductBySlug(slug: string): Promise<AgentProductSummary | null> {
  try {
    const product = await findProductBySlug(slug, false);
    if (product) {
      const availableVariantsStock = Array.isArray(product.variants) && product.variants.length > 0
        ? product.variants.reduce((sum, v) => sum + (v.isActive ? v.stockQuantity : 0), 0)
        : product.stockQuantity;
      const primaryImage =
        Array.isArray(product.images) && product.images.length > 0
          ? typeof product.images[0] === "string"
            ? product.images[0]
            : product.images[0]?.url || null
          : null;
      return {
        id: product.id,
        name: product.name,
        slug: product.slug,
        description: product.description || "",
        price: Number(product.price) || 0,
        compareAtPrice: product.compareAtPrice != null ? Number(product.compareAtPrice) : null,
        categoryName: product.category?.name || "3D Printed Products",
        categorySlug: product.category?.slug || "all",
        stockQuantity: availableVariantsStock,
        inStock: availableVariantsStock > 0,
        imageUrl: primaryImage,
      };
    }
  } catch {
    // Fallback to sample catalog when DB is unavailable
  }

  const sample = SAMPLE_PRODUCTS.find((p) => p.slug === slug && p.isActive);
  if (!sample) return null;
  return {
    id: sample.id,
    name: sample.name,
    slug: sample.slug,
    description: sample.description,
    price: sample.price,
    compareAtPrice: sample.compareAtPrice,
    categoryName: sample.category,
    categorySlug: sample.categorySlug,
    stockQuantity: sample.stockQuantity,
    inStock: sample.stockQuantity > 0,
    imageUrl: sample.image || null,
  };
}
