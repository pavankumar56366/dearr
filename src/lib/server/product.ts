import "server-only";
import crypto from "crypto";
import { query, withTransaction } from "./db";
import { PoolConnection } from "mysql2/promise";
import { recordProductPriceChange } from "./price-history";
import { normalizeCategorySlug } from "../category-slugs";
import { getSchemaCapabilities } from "./schema-compat";
import { attachRatingSummariesToProducts, getProductRatingSummariesBatch } from "./customer-reviews";

export interface ProductImage {
  id: string;
  productId: string;
  colorId: string | null;
  storagePath: string;
  url: string;
  altText: string | null;
  sortOrder: number;
  createdAt: Date;
}

export interface ProductVariant {
  id: string;
  productId: string;
  colorId?: string | null;
  sizeName?: string | null;
  name: string;
  sku: string;
  price: number | null;
  stockQuantity: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductColor {
  id: string;
  productId: string;
  name: string;
  slug: string;
  hex: string;
  sku: string | null;
  stock: number;
  reservedStock: number;
  availableStock: number;
  priceOverride: number | null;
  sortOrder: number;
  isActive: boolean;
  images: ProductImage[];
  primaryImage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductCategoryInfo {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface Product {
  id: string;
  categoryId: string | null;
  category?: ProductCategoryInfo | null;
  name: string;
  slug: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  stockQuantity: number;
  isFeatured: boolean;
  isActive: boolean;
  hasColors: boolean;
  requiresOptions?: boolean;
  codEnabled: boolean;
  codFee?: number | null;
  dispatchLeadDays?: number;
  dispatchTimelineText?: string | null;
  ratingSummary?: { averageRating: number; reviewCount: number } | null;
  image?: string;
  images: ProductImage[];
  variants: ProductVariant[];
  colors: ProductColor[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductListFilters {
  categoryId?: string;
  categorySlug?: string;
  isFeatured?: boolean;
  isActive?: boolean;
  search?: string;
  page?: number;
  pageSize?: number;
  sort?: "price-asc" | "price-desc" | "newest" | "featured";
}

export interface CreateProductColorInput {
  id?: string;
  name: string;
  slug?: string;
  hex: string;
  sku?: string | null;
  stock: number;
  priceOverride?: number | null;
  sortOrder?: number;
  isActive?: boolean;
}

export interface CreateProductImageInput {
  id?: string;
  colorId?: string | null;
  storagePath: string;
  altText?: string | null;
  sortOrder?: number;
}

export interface CreateProductInput {
  id?: string;
  categoryId?: string | null;
  name: string;
  slug?: string;
  description: string;
  price: number;
  compareAtPrice?: number | null;
  stockQuantity: number;
  isFeatured?: boolean;
  isActive?: boolean;
  hasColors?: boolean;
  codEnabled?: boolean;
  codFee?: number | null;
  dispatchLeadDays?: number;
  dispatchTimelineText?: string | null;
  images?: CreateProductImageInput[];
  variants?: Array<{
    id?: string;
    colorId?: string | null;
    sizeName?: string | null;
    name: string;
    sku: string;
    price?: number | null;
    stockQuantity: number;
    isActive?: boolean;
  }>;
  colors?: CreateProductColorInput[];
}

export interface UpdateProductInput {
  categoryId?: string | null;
  name?: string;
  slug?: string;
  description?: string;
  price?: number;
  compareAtPrice?: number | null;
  stockQuantity?: number;
  isFeatured?: boolean;
  isActive?: boolean;
  hasColors?: boolean;
  codEnabled?: boolean;
  codFee?: number | null;
  dispatchLeadDays?: number;
  dispatchTimelineText?: string | null;
  images?: CreateProductImageInput[];
  variants?: Array<{
    id?: string;
    colorId?: string | null;
    sizeName?: string | null;
    name: string;
    sku: string;
    price?: number | null;
    stockQuantity: number;
    isActive?: boolean;
  }>;
  colors?: CreateProductColorInput[];
}

export class ProductValidationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ProductValidationError";
    this.statusCode = statusCode;
  }
}

/**
 * Normalizes a slug to lowercase alphanumeric with single hyphens.
 */
export function generateSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || `product-${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * Validates a slug format. Must be URL-safe (lowercase alphanumeric + hyphens).
 */
export function validateSlug(slug: string): void {
  if (!slug || typeof slug !== "string") {
    throw new ProductValidationError("Slug must be a non-empty string", 400);
  }
  const clean = slug.trim().toLowerCase();
  if (clean.length < 2 || clean.length > 255) {
    throw new ProductValidationError("Slug must be between 2 and 255 characters", 400);
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(clean)) {
    throw new ProductValidationError(
      "Invalid slug format: Only lowercase alphanumeric characters and single hyphens are allowed",
      400
    );
  }
}

/**
 * Normalizes a storage path into a public URL.
 */
export function toPublicUrl(storagePath: string | null | undefined): string {
  if (!storagePath) return "";
  const trimmed = storagePath.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

/**
 * Validates a hexadecimal color code (#RGB or #RRGGBB).
 */
export function validateHexColor(hex: string): string {
  if (!hex || typeof hex !== "string") {
    throw new ProductValidationError("Hex color is required", 400);
  }
  const clean = hex.trim().toUpperCase();
  if (!/^#([0-9A-F]{3}|[0-9A-F]{6})$/i.test(clean)) {
    throw new ProductValidationError(
      `Invalid hex color format: '${hex}'. Must be a valid hex color code (e.g., #FF69B4 or #FFF)`,
      400
    );
  }
  return clean;
}

/**
 * Normalizes a color name to a clean URL slug.
 */
export function generateColorSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "color";
}

/**
 * Maps raw database rows or API objects to a sanitized ProductImage object.
 */
export function toProductImage(row: any): ProductImage {
  const rawPath = row.storage_path || row.storagePath || row.url || "";
  const pubUrl = toPublicUrl(row.url || rawPath);
  return {
    id: row.id || `img-${row.product_id || row.productId || crypto.randomUUID()}`,
    productId: row.product_id || row.productId || "",
    colorId: row.color_id || row.colorId || null,
    storagePath: rawPath || pubUrl,
    url: pubUrl,
    altText: row.alt_text ?? row.altText ?? null,
    sortOrder: Number(row.sort_order ?? row.sortOrder ?? 0),
    createdAt: row.created_at
      ? new Date(row.created_at)
      : row.createdAt
      ? new Date(row.createdAt)
      : new Date(),
  };
}

/**
 * Maps raw database rows to a sanitized ProductVariant object.
 */
function toProductVariant(row: any): ProductVariant {
  const rawColorId = row.color_id || row.colorId;
  const rawSizeName = row.size_name || row.sizeName;
  return {
    id: row.id,
    productId: row.product_id,
    colorId: typeof rawColorId === "string" && rawColorId.trim().length > 0 ? rawColorId.trim() : null,
    sizeName: typeof rawSizeName === "string" && rawSizeName.trim().length > 0 ? rawSizeName.trim() : null,
    name: row.name,
    sku: row.sku,
    price: row.price !== null && row.price !== undefined ? Number(row.price) : null,
    stockQuantity: Number(row.stock_quantity ?? 0),
    isActive: Boolean(row.is_active),
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/**
 * Maps raw database rows and associated images to a sanitized ProductColor object.
 */
export function toProductColor(row: any, images: ProductImage[] = []): ProductColor {
  const colorImages = images.filter((img) => img.colorId === row.id);
  const primaryImage = colorImages.length > 0 ? colorImages[0].url : null;
  const stock = Number(row.stock ?? 0);
  const reservedStock = Number(row.reserved_stock ?? 0);
  const availableStock = Math.max(0, stock - reservedStock);

  return {
    id: row.id,
    productId: row.product_id,
    name: row.name,
    slug: row.slug,
    hex: row.hex,
    sku: row.sku || null,
    stock,
    reservedStock,
    availableStock,
    priceOverride:
      row.price_override !== null && row.price_override !== undefined
        ? Number(row.price_override)
        : null,
    sortOrder: Number(row.sort_order ?? 0),
    isActive: Boolean(row.is_active === 1 || row.is_active === true),
    images: colorImages,
    primaryImage,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/**
 * Maps raw database row and associated relations to a sanitized Product object.
 */
function toProduct(
  row: any,
  category: ProductCategoryInfo | null = null,
  images: ProductImage[] = [],
  variants: ProductVariant[] = [],
  colors: ProductColor[] = []
): Product {
  const hasColors = Boolean(row.has_colors === 1 || row.has_colors === true);

  // Fallback image precedence:
  // 1. First active in-stock color primary image (if colors enabled)
  // 2. First shared image (colorId === null)
  // 3. First available image
  // 4. Sample placeholder
  let primaryImageUrl = "";
  if (hasColors && colors.length > 0) {
    const activeColorWithImage = colors.find((c) => c.isActive && c.primaryImage);
    if (activeColorWithImage?.primaryImage) {
      primaryImageUrl = activeColorWithImage.primaryImage;
    }
  }

  if (!primaryImageUrl) {
    const sharedImage = images.find((img) => !img.colorId);
    if (sharedImage?.url) {
      primaryImageUrl = sharedImage.url;
    } else if (images.length > 0 && images[0].url) {
      primaryImageUrl = images[0].url;
    } else if (row.primary_image) {
      primaryImageUrl = toPublicUrl(row.primary_image);
    } else {
      primaryImageUrl = "/product-samples/1.jpeg";
    }
  }

  return {
    id: row.id,
    categoryId: row.category_id ?? null,
    category: category,
    name: row.name,
    slug: row.slug,
    description: row.description,
    price: Number(row.price),
    compareAtPrice:
      row.compare_at_price !== null && row.compare_at_price !== undefined
        ? Number(row.compare_at_price)
        : null,
    stockQuantity: Number(row.stock_quantity ?? 0),
    isFeatured: Boolean(row.is_featured),
    isActive: Boolean(row.is_active),
    hasColors,
    codEnabled: Boolean(row.cod_enabled !== undefined && row.cod_enabled !== null ? row.cod_enabled : 1),
    codFee: row.cod_fee !== null && row.cod_fee !== undefined ? Number(row.cod_fee) : null,
    dispatchLeadDays: Number(row.dispatch_lead_days ?? 2),
    dispatchTimelineText: row.dispatch_timeline_text ?? null,
    image: primaryImageUrl,
    images,
    variants,
    colors,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/**
 * Finds a single product by primary key UUID.
 * Includes category, images, variants, and color variants.
 */
export async function findProductById(
  id: string,
  includeInactive = false
): Promise<Product | null> {
  const cleanId = id?.trim();
  if (!cleanId) return null;

  let sql = `
    SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.description AS category_description
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.id = ?
  `;
  const params: any[] = [cleanId];

  if (!includeInactive) {
    sql += " AND p.is_active = 1";
  }

  sql += " LIMIT 1";

  const rows = await query<any[]>(sql, params);
  if (!rows || rows.length === 0) {
    return null;
  }

  const row = rows[0];

  const category: ProductCategoryInfo | null = row.category_id
    ? {
        id: row.category_id,
        name: row.category_name,
        slug: row.category_slug,
        description: row.category_description ?? null,
      }
    : null;

  const [imageRows, variantRows, colorRows] = await Promise.all([
    query<any[]>(
      "SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, created_at ASC",
      [cleanId]
    ),
    query<any[]>(
      "SELECT * FROM product_variants WHERE product_id = ? ORDER BY created_at ASC",
      [cleanId]
    ),
    query<any[]>(
      "SELECT * FROM product_colors WHERE product_id = ? ORDER BY sort_order ASC, created_at ASC",
      [cleanId]
    ),
  ]);

  const images = (imageRows || []).map(toProductImage);
  const variants = (variantRows || []).map(toProductVariant);
  let colors = (colorRows || []).map((cr) => toProductColor(cr, images));

  if (!includeInactive) {
    colors = colors.filter((c) => c.isActive);
  }

  const ratingsMap = await getProductRatingSummariesBatch([row.id]);
  const prod = toProduct(row, category, images, variants, colors);
  return { ...prod, ratingSummary: ratingsMap.get(row.id) ?? null };
}

/**
 * Finds a single product by unique URL slug.
 * Includes category, images, variants, and color variants.
 */
export async function findProductBySlug(
  slug: string,
  includeInactive = false
): Promise<Product | null> {
  const cleanSlug = slug?.trim().toLowerCase();
  if (!cleanSlug) return null;

  let sql = `
    SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.description AS category_description
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.slug = ?
  `;
  const params: any[] = [cleanSlug];

  if (!includeInactive) {
    sql += " AND p.is_active = 1";
  }

  sql += " LIMIT 1";

  const rows = await query<any[]>(sql, params);
  if (!rows || rows.length === 0) {
    return null;
  }

  const row = rows[0];

  const category: ProductCategoryInfo | null = row.category_id
    ? {
        id: row.category_id,
        name: row.category_name,
        slug: row.category_slug,
        description: row.category_description ?? null,
      }
    : null;

  const [imageRows, variantRows, colorRows] = await Promise.all([
    query<any[]>(
      "SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, created_at ASC",
      [row.id]
    ),
    query<any[]>(
      "SELECT * FROM product_variants WHERE product_id = ? ORDER BY created_at ASC",
      [row.id]
    ),
    query<any[]>(
      "SELECT * FROM product_colors WHERE product_id = ? ORDER BY sort_order ASC, created_at ASC",
      [row.id]
    ),
  ]);

  const images = (imageRows || []).map(toProductImage);
  const variants = (variantRows || []).map(toProductVariant);
  let colors = (colorRows || []).map((cr) => toProductColor(cr, images));

  if (!includeInactive) {
    colors = colors.filter((c) => c.isActive);
  }

  const ratingsMap = await getProductRatingSummariesBatch([row.id]);
  const prod = toProduct(row, category, images, variants, colors);
  return { ...prod, ratingSummary: ratingsMap.get(row.id) ?? null };
}

/**
 * Retrieves related products for a product details page.
 * Prioritizes active products from the same category, followed by newest catalog items,
 * excluding the current product, in a single index-backed SQL query.
 */
export async function getRelatedProducts(
  productId: string,
  categoryId: string | null = null,
  limit = 4
): Promise<Product[]> {
  const cleanId = productId?.trim();
  if (!cleanId) return [];

  const safeLimit = Math.min(20, Math.max(1, limit));

  const sql = `
    SELECT p.id, p.category_id, p.name, p.slug, p.price, p.compare_at_price, p.stock_quantity, p.is_featured, p.is_active,
           (p.has_colors OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1)) AS requires_options,
           p.created_at, p.updated_at,
           c.name AS category_name, c.slug AS category_slug, c.description AS category_description,
           (
             SELECT pi.storage_path 
             FROM product_images pi 
             WHERE pi.product_id = p.id 
             ORDER BY pi.sort_order ASC, pi.created_at ASC 
             LIMIT 1
           ) AS primary_image
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.id != ? AND p.is_active = 1
    ORDER BY (CASE WHEN p.category_id = ? THEN 0 ELSE 1 END) ASC, p.created_at DESC
    LIMIT ?
  `;

  const rows = await query<any[]>(sql, [cleanId, categoryId || "", safeLimit]);
  if (!rows || rows.length === 0) {
    return [];
  }

  const products = await attachRatingSummariesToProducts(
    rows.map((row) => {
      const category: ProductCategoryInfo | null = row.category_id
        ? {
            id: row.category_id,
            name: row.category_name,
            slug: row.category_slug,
            description: row.category_description ?? null,
          }
        : null;

      const images: ProductImage[] = row.primary_image
        ? [
            {
              id: `img-${row.id}`,
              productId: row.id,
              colorId: null,
              storagePath: row.primary_image,
              url: toPublicUrl(row.primary_image),
              altText: row.name,
              sortOrder: 0,
              createdAt: new Date(row.created_at),
            },
          ]
        : [];

      return { ...toProduct(row, category, images, []), requiresOptions: Boolean(row.requires_options) };
    })
  );
  return products;
}

/**
 * Explicit catalog initialization. Existing records are owned by the administrator
 * and must never be overwritten, even when a forced import is requested.
 */
export async function ensureCatalogSeeded(force = false): Promise<{ count: number; seeded: boolean }> {
  const { SAMPLE_CATEGORIES, SAMPLE_PRODUCTS } = await import("@/data/sample-products");

  return withTransaction(async (conn) => {
    const [countRows] = await conn.execute<any[]>("SELECT COUNT(*) AS total FROM products");
    const count = Number(countRows[0]?.total ?? 0);
    if (count > 0 && !force) {
      return { count, seeded: false };
    }

    // 1. Seed Categories
    const categoryIdMap = new Map<string, string>();
    for (const cat of SAMPLE_CATEGORIES) {
      const rawSlug = (cat as any).rawSlug || cat.slug;
      const [existing] = await conn.execute<any[]>(
        "SELECT id FROM categories WHERE slug = ? OR slug = ? LIMIT 1",
        [cat.slug, rawSlug]
      );
      let catId: string;
      if (existing && existing.length > 0) {
        catId = existing[0].id;
      } else {
        catId = crypto.randomUUID();
        await conn.execute(
          "INSERT INTO categories (id, name, slug, description, is_active) VALUES (?, ?, ?, ?, 1)",
          [catId, cat.name, cat.slug, cat.description]
        );
      }
      categoryIdMap.set(cat.slug, catId);
      if (rawSlug) categoryIdMap.set(rawSlug, catId);
    }

    // 2. Seed Products
    let inserted = 0;
    for (const prod of SAMPLE_PRODUCTS) {
      const [existing] = await conn.execute<any[]>(
        "SELECT id FROM products WHERE slug = ? LIMIT 1",
        [prod.slug]
      );
      let prodId: string;
      const catId = categoryIdMap.get(prod.categorySlug) || categoryIdMap.get((prod as any).rawCategorySlug) || null;

      if (existing && existing.length > 0) {
        continue;
      } else {
        prodId = crypto.randomUUID();
        await conn.execute(
          `INSERT INTO products (
            id, category_id, name, slug, description, price, compare_at_price,
            stock_quantity, is_featured, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            prodId,
            catId,
            prod.name,
            prod.slug,
            prod.description,
            prod.price,
            prod.compareAtPrice,
            prod.stockQuantity,
            prod.isFeatured ? 1 : 0,
            prod.isActive ? 1 : 0,
          ]
        );
        inserted++;

        if (prod.image) {
          const imgId = crypto.randomUUID();
          await conn.execute(
            "INSERT INTO product_images (id, product_id, storage_path, alt_text, sort_order) VALUES (?, ?, ?, ?, 0)",
            [imgId, prodId, prod.image, prod.name]
          );
        }

        if (prod.variants && prod.variants.length > 0) {
          for (const variant of prod.variants) {
            const varId = crypto.randomUUID();
            await conn.execute(
              "INSERT INTO product_variants (id, product_id, name, sku, price, stock_quantity, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)",
              [
                varId,
                prodId,
                variant.name,
                variant.sku || `SKU-${prod.slug.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase()}-${varId.slice(0, 8).toUpperCase()}`,
                variant.price ?? prod.price,
                variant.stockQuantity,
                variant.isActive ? 1 : 0,
              ]
            );
          }
        }
      }
    }

    return { count: inserted, seeded: inserted > 0 };
  });
}

/**
 * Lists products matching filter criteria with pagination.
 */
export async function listProducts(filters: ProductListFilters = {}): Promise<{
  products: Product[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize || 24));
  const offset = (page - 1) * pageSize;

  const whereConditions: string[] = [];
  const queryParams: any[] = [];

  // Active status filter (defaults to active=1 for public queries)
  if (filters.isActive !== undefined) {
    whereConditions.push("p.is_active = ?");
    queryParams.push(filters.isActive ? 1 : 0);
  } else {
    whereConditions.push("p.is_active = 1");
  }

  // Featured filter
  if (filters.isFeatured !== undefined) {
    whereConditions.push("p.is_featured = ?");
    queryParams.push(filters.isFeatured ? 1 : 0);
  }

  // Category ID filter
  if (filters.categoryId) {
    whereConditions.push("p.category_id = ?");
    queryParams.push(filters.categoryId.trim());
  }

  // Category Slug filter (supports kebab-case, SCREAMING_SNAKE_CASE, and canonical aliases)
  if (filters.categorySlug) {
    const raw = filters.categorySlug.trim().toLowerCase();
    const canonical = normalizeCategorySlug(raw);
    const withHyphen = canonical.replace(/_/g, "-");
    const withUnderscore = canonical.replace(/-/g, "_");
    whereConditions.push("(c.slug = ? OR c.slug = ? OR LOWER(c.slug) = ? OR c.slug = ? OR LOWER(c.slug) = ?)");
    queryParams.push(withHyphen, withUnderscore, canonical, raw, raw.replace(/_/g, "-"));
  }

  // Search keyword (matches in name or description)
  if (filters.search && filters.search.trim()) {
    whereConditions.push("(p.name LIKE ? OR p.description LIKE ?)");
    const searchTerm = `%${filters.search.trim()}%`;
    queryParams.push(searchTerm, searchTerm);
  }

  const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(" AND ")}` : "";

  // 1. Count query
  const countSql = `
    SELECT COUNT(*) AS total
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    ${whereClause}
  `;
  const countRows = await query<any[]>(countSql, queryParams);
  const total = Number(countRows[0]?.total ?? 0);
  const totalPages = Math.ceil(total / pageSize) || 0;

  if (total === 0) {
    return {
      products: [],
      pagination: { page, pageSize, total: 0, totalPages: 0 },
    };
  }

  // 2. Sorting
  let orderBy = "p.created_at DESC";
  switch (filters.sort) {
    case "price-asc":
      orderBy = "p.price ASC, p.created_at DESC";
      break;
    case "price-desc":
      orderBy = "p.price DESC, p.created_at DESC";
      break;
    case "featured":
      orderBy = "p.is_featured DESC, p.created_at DESC";
      break;
    case "newest":
    default:
      orderBy = "p.created_at DESC";
      break;
  }

  // 3. Data query
  const dataSql = `
    SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.description AS category_description
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    ${whereClause}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `;
  const dataParams = [...queryParams, pageSize, offset];
  const productRows = await query<any[]>(dataSql, dataParams);

  if (!productRows || productRows.length === 0) {
    return {
      products: [],
      pagination: { page, pageSize, total, totalPages },
    };
  }

  const productIds = productRows.map((r) => r.id);

  // Batch query images, variants, and colors for retrieved products
  const placeholders = productIds.map(() => "?").join(", ");
  const [imagesRows, variantsRows, colorsRows] = await Promise.all([
    query<any[]>(
      `SELECT * FROM product_images WHERE product_id IN (${placeholders}) ORDER BY sort_order ASC, created_at ASC`,
      productIds
    ),
    query<any[]>(
      `SELECT * FROM product_variants WHERE product_id IN (${placeholders}) ORDER BY created_at ASC`,
      productIds
    ),
    query<any[]>(
      `SELECT * FROM product_colors WHERE product_id IN (${placeholders}) ORDER BY sort_order ASC, created_at ASC`,
      productIds
    ),
  ]);

  const imagesByProductId = new Map<string, ProductImage[]>();
  for (const row of imagesRows || []) {
    const img = toProductImage(row);
    if (!imagesByProductId.has(img.productId)) {
      imagesByProductId.set(img.productId, []);
    }
    imagesByProductId.get(img.productId)!.push(img);
  }

  const variantsByProductId = new Map<string, ProductVariant[]>();
  for (const row of variantsRows || []) {
    const v = toProductVariant(row);
    if (!variantsByProductId.has(v.productId)) {
      variantsByProductId.set(v.productId, []);
    }
    variantsByProductId.get(v.productId)!.push(v);
  }

  const colorsByProductId = new Map<string, ProductColor[]>();
  for (const row of colorsRows || []) {
    const productImages = imagesByProductId.get(row.product_id) || [];
    const color = toProductColor(row, productImages);
    if (!colorsByProductId.has(row.product_id)) {
      colorsByProductId.set(row.product_id, []);
    }
    // If public filter (filters.isActive === 1 or not explicitly admin-view), only include active colors
    if (filters.isActive === false || filters.isActive === undefined || color.isActive) {
      colorsByProductId.get(row.product_id)!.push(color);
    }
  }

  const products = await attachRatingSummariesToProducts(
    productRows.map((row) => {
      const category: ProductCategoryInfo | null = row.category_id
        ? {
            id: row.category_id,
            name: row.category_name,
            slug: row.category_slug,
            description: row.category_description ?? null,
          }
        : null;
      return toProduct(
        row,
        category,
        imagesByProductId.get(row.id) || [],
        variantsByProductId.get(row.id) || [],
        colorsByProductId.get(row.id) || []
      );
    })
  );

  return {
    products,
    pagination: {
      page,
      pageSize,
      total,
      totalPages,
    },
  };
}

/**
 * Creates a new product with associated images and variants inside a managed transaction.
 */
export async function createProduct(input: CreateProductInput): Promise<Product> {
  const id = input.id?.trim() || crypto.randomUUID();
  const name = input.name?.trim();
  if (!name || name.length < 2 || name.length > 255) {
    throw new ProductValidationError("Product name is required (2–255 characters)", 400);
  }

  const slug = input.slug ? input.slug.trim().toLowerCase() : generateSlug(name);
  validateSlug(slug);

  if (typeof input.description !== "string" || input.description.trim().length === 0) {
    throw new ProductValidationError("Product description is required", 400);
  }
  const description = input.description.trim();

  if (typeof input.price !== "number" || isNaN(input.price) || input.price < 0) {
    throw new ProductValidationError("Product price must be a valid non-negative number", 400);
  }
  const price = input.price;

  let compareAtPrice: number | null = null;
  if (input.compareAtPrice !== undefined && input.compareAtPrice !== null) {
    if (typeof input.compareAtPrice !== "number" || isNaN(input.compareAtPrice) || input.compareAtPrice < 0) {
      throw new ProductValidationError("Compare at price must be a valid non-negative number or null", 400);
    }
    compareAtPrice = input.compareAtPrice;
  }

  if (typeof input.stockQuantity !== "number" || !Number.isInteger(input.stockQuantity) || input.stockQuantity < 0) {
    throw new ProductValidationError("Stock quantity must be a non-negative integer", 400);
  }
  const stockQuantity = input.stockQuantity;

  const isFeatured = Boolean(input.isFeatured);
  const isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;
  const schemaCaps = await getSchemaCapabilities();

  await withTransaction(async (conn: PoolConnection) => {
    // Check slug uniqueness
    const [existingSlug] = await conn.execute(
      "SELECT id FROM products WHERE slug = ? LIMIT 1",
      [slug]
    );
    if ((existingSlug as any[]).length > 0) {
      throw new ProductValidationError(`A product with slug '${slug}' already exists`, 409);
    }

    // Verify category exists if provided
    let categoryId: string | null = null;
    if (input.categoryId && input.categoryId.trim()) {
      const cleanCatId = input.categoryId.trim();
      const [catRows] = await conn.execute(
        "SELECT id FROM categories WHERE id = ? OR slug = ? OR name = ? LIMIT 1",
        [cleanCatId, cleanCatId, cleanCatId]
      );
      if ((catRows as any[]).length === 0) {
        throw new ProductValidationError(`Referenced category '${cleanCatId}' does not exist`, 400);
      }
      categoryId = (catRows as any[])[0].id;
    }

    const hasColors = Boolean(input.hasColors);
    const codEnabled = input.codEnabled !== undefined ? Boolean(input.codEnabled) : true;
    const codFee =
      input.codFee !== undefined && input.codFee !== null && Number.isFinite(Number(input.codFee))
        ? Number(input.codFee)
        : null;
    const rawLeadDays = Number(input.dispatchLeadDays);
    const dispatchLeadDays =
      input.dispatchLeadDays !== undefined && Number.isFinite(rawLeadDays) ? rawLeadDays : 2;
    const dispatchTimelineText = input.dispatchTimelineText?.trim() || null;

    // Insert Product row dynamically based on detected DB columns
    const insertCols = [
      "id",
      "category_id",
      "name",
      "slug",
      "description",
      "price",
      "compare_at_price",
      "stock_quantity",
      "is_featured",
      "is_active",
    ];
    const insertVals: any[] = [
      id,
      categoryId,
      name,
      slug,
      description,
      price,
      compareAtPrice,
      stockQuantity,
      isFeatured ? 1 : 0,
      isActive ? 1 : 0,
    ];

    if (schemaCaps.productsHasHasColors) {
      insertCols.push("has_colors");
      insertVals.push(hasColors ? 1 : 0);
    }
    if (schemaCaps.productsHasCodEnabled) {
      insertCols.push("cod_enabled");
      insertVals.push(codEnabled ? 1 : 0);
    }
    if (schemaCaps.productsHasCodFee) {
      insertCols.push("cod_fee");
      insertVals.push(codFee);
    }
    if (schemaCaps.productsHasDispatchLeadDays) {
      insertCols.push("dispatch_lead_days");
      insertVals.push(dispatchLeadDays);
    }
    if (schemaCaps.productsHasDispatchTimelineText) {
      insertCols.push("dispatch_timeline_text");
      insertVals.push(dispatchTimelineText);
    }

    const placeholders = insertCols.map(() => "?").join(", ");
    const insertProductSql = `INSERT INTO products (${insertCols.join(", ")}) VALUES (${placeholders})`;
    await conn.execute(insertProductSql, insertVals);

    // Insert Colors if provided and hasColors is enabled
    const validColorIds = new Set<string>();
    if (hasColors && input.colors && Array.isArray(input.colors)) {
      if (input.colors.length > 12) {
        throw new ProductValidationError("Maximum 12 colors allowed per product", 400);
      }
      const seenNames = new Set<string>();
      const seenSlugs = new Set<string>();

      for (let i = 0; i < input.colors.length; i++) {
        const c = input.colors[i];
        if (!c.name || typeof c.name !== "string" || c.name.trim().length === 0) {
          throw new ProductValidationError("Color name is required", 400);
        }
        const colorName = c.name.trim();
        const normName = colorName.toLowerCase();
        if (seenNames.has(normName)) {
          throw new ProductValidationError(`Duplicate color name '${colorName}' within product`, 400);
        }
        seenNames.add(normName);

        const hex = validateHexColor(c.hex);
        const colorSlug = c.slug ? generateColorSlug(c.slug) : generateColorSlug(colorName);
        if (seenSlugs.has(colorSlug)) {
          throw new ProductValidationError(`Duplicate color slug '${colorSlug}' within product`, 400);
        }
        seenSlugs.add(colorSlug);

        const cStock =
          typeof c.stock === "number" && !isNaN(c.stock) ? Math.max(0, Math.floor(c.stock)) : 0;
        const cPrice =
          c.priceOverride !== undefined &&
          c.priceOverride !== null &&
          !isNaN(c.priceOverride) &&
          c.priceOverride >= 0
            ? c.priceOverride
            : null;

        const cSku = c.sku ? c.sku.trim().toUpperCase() : null;
        if (cSku) {
          const [existingSku] = await conn.execute(
            "SELECT id FROM product_colors WHERE sku = ? LIMIT 1",
            [cSku]
          );
          if ((existingSku as any[]).length > 0) {
            throw new ProductValidationError(`Color SKU '${cSku}' already exists`, 409);
          }
        }

        const colorId = c.id?.trim() || crypto.randomUUID();
        validColorIds.add(colorId);
        const sortOrder = c.sortOrder !== undefined ? c.sortOrder : i;
        const cActive = c.isActive !== false ? 1 : 0;

        await conn.execute(
          `INSERT INTO product_colors (
            id, product_id, name, slug, hex, sku, stock, reserved_stock,
            price_override, sort_order, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NOW(), NOW())`,
          [colorId, id, colorName, colorSlug, hex, cSku, cStock, cPrice, sortOrder, cActive]
        );
      }
    }

    // Insert Images if provided (with optional colorId for color-specific images)
    if (input.images && Array.isArray(input.images)) {
      for (let i = 0; i < input.images.length; i++) {
        const img = input.images[i];
        if (!img.storagePath || typeof img.storagePath !== "string") {
          throw new ProductValidationError("Each image must have a valid storagePath", 400);
        }
        const imgId = img.id?.trim() || crypto.randomUUID();
        const colorId = img.colorId?.trim() || null;
        const sortOrder = img.sortOrder !== undefined ? img.sortOrder : i;
        if (schemaCaps.productImagesHasColorId) {
          await conn.execute(
            "INSERT INTO product_images (id, product_id, color_id, storage_path, alt_text, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
            [imgId, id, colorId, img.storagePath.trim(), img.altText?.trim() || null, sortOrder]
          );
        } else {
          await conn.execute(
            "INSERT INTO product_images (id, product_id, storage_path, alt_text, sort_order) VALUES (?, ?, ?, ?, ?)",
            [imgId, id, img.storagePath.trim(), img.altText?.trim() || null, sortOrder]
          );
        }
      }
    }

    // Insert Variants if provided
    if (input.variants && Array.isArray(input.variants)) {
      const seenVariantIds = new Set<string>();
      const seenCombos = new Set<string>();
      for (const v of input.variants) {
        if (!v.name || typeof v.name !== "string" || v.name.trim().length === 0) {
          throw new ProductValidationError("Variant name is required", 400);
        }
        if (!v.sku || typeof v.sku !== "string" || v.sku.trim().length === 0) {
          throw new ProductValidationError("Variant SKU is required", 400);
        }
        const sku = v.sku.trim();
        // Check SKU uniqueness
        const [existingSku] = await conn.execute(
          "SELECT id FROM product_variants WHERE sku = ? LIMIT 1",
          [sku]
        );
        if ((existingSku as any[]).length > 0) {
          throw new ProductValidationError(`Variant SKU '${sku}' already exists`, 409);
        }

        const rawVarId = typeof v.id === "string" ? v.id.trim() : "";
        const cleanVarId = rawVarId.length > 0 ? rawVarId : null;
        if (cleanVarId) {
          if (seenVariantIds.has(cleanVarId)) {
            throw new ProductValidationError(
              `Duplicate variant ID '${cleanVarId}' provided in variants array`,
              400
            );
          }
          seenVariantIds.add(cleanVarId);

          const [existingVar]: any = await conn.execute(
            "SELECT id FROM product_variants WHERE id = ? LIMIT 1",
            [cleanVarId]
          );
          if (existingVar.length > 0) {
            throw new ProductValidationError(
              `Variant ID '${cleanVarId}' already exists`,
              409
            );
          }
        }

        const vPrice = v.price !== undefined && v.price !== null ? v.price : null;
        if (vPrice !== null && (typeof vPrice !== "number" || isNaN(vPrice) || vPrice < 0)) {
          throw new ProductValidationError("Variant price must be non-negative or null", 400);
        }

        const vStock = v.stockQuantity !== undefined ? v.stockQuantity : 0;
        if (typeof vStock !== "number" || !Number.isInteger(vStock) || vStock < 0) {
          throw new ProductValidationError("Variant stock quantity must be a non-negative integer", 400);
        }

        // Validate colorId belongs to this product
        let colorId: string | null = null;
        if (v.colorId !== undefined && v.colorId !== null) {
          if (typeof v.colorId !== "string") {
            throw new ProductValidationError("Variant colorId must be a valid string", 400);
          }
          const cleanColorId = v.colorId.trim();
          if (cleanColorId.length > 0) {
            if (!validColorIds.has(cleanColorId)) {
              throw new ProductValidationError(
                `Referenced colorId '${cleanColorId}' does not belong to this product`,
                400
              );
            }
            colorId = cleanColorId;
          }
        }

        // Validate sizeName is bounded and trimmed
        let sizeName: string | null = null;
        if (v.sizeName !== undefined && v.sizeName !== null) {
          if (typeof v.sizeName !== "string") {
            throw new ProductValidationError("Variant size name must be a valid string", 400);
          }
          const cleanSizeName = v.sizeName.trim();
          if (cleanSizeName.length > 100) {
            throw new ProductValidationError(
              "Variant size name cannot exceed 100 characters",
              400
            );
          }
          if (cleanSizeName.length > 0) {
            sizeName = cleanSizeName;
          }
        }

        // Enforce combination uniqueness in memory
        if (colorId !== null || sizeName !== null) {
          const comboKey = `${colorId ?? "00000000-0000-0000-0000-000000000000"}::${(sizeName ?? "").toLowerCase()}`;
          if (seenCombos.has(comboKey)) {
            throw new ProductValidationError(
              `Duplicate variant combination '${v.name}' within product`,
              400
            );
          }
          seenCombos.add(comboKey);
        }

        const varId = cleanVarId || crypto.randomUUID();
        const varCols = ["id", "product_id"];
        const varVals: any[] = [varId, id];
        if (schemaCaps.variantsHasColorId) {
          varCols.push("color_id");
          varVals.push(colorId);
        }
        if (schemaCaps.variantsHasSizeName) {
          varCols.push("size_name");
          varVals.push(sizeName);
        }
        varCols.push("name", "sku", "price", "stock_quantity", "is_active");
        varVals.push(v.name.trim(), sku, vPrice, vStock, v.isActive !== false ? 1 : 0);
        await conn.execute(
          `INSERT INTO product_variants (${varCols.join(", ")}) VALUES (${varCols.map(() => "?").join(", ")})`,
          varVals
        );
      }
    }
  });

  // Fetch and return the fully populated created product after transaction commits
  const created = await findProductById(id, true);
  if (!created) {
    throw new Error("Failed to retrieve product immediately after creation");
  }
  return created;
}

/**
 * Updates an existing product and optionally replaces its images or variants inside a transaction.
 */
export async function updateProduct(
  id: string,
  input: UpdateProductInput
): Promise<Product | null> {
  const cleanId = id?.trim();
  if (!cleanId) return null;

  const schemaCaps = await getSchemaCapabilities();

  const exists = await withTransaction(async (conn: PoolConnection) => {
    // Verify product exists
    const [existingRows] = await conn.execute(
      "SELECT * FROM products WHERE id = ? LIMIT 1",
      [cleanId]
    );
    if ((existingRows as any[]).length === 0) {
      return false;
    }
    const current = (existingRows as any[])[0];

    const fields: string[] = [];
    const values: any[] = [];

    // Name update
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (name.length < 2 || name.length > 255) {
        throw new ProductValidationError("Product name must be between 2 and 255 characters", 400);
      }
      fields.push("name = ?");
      values.push(name);
    }

    // Slug update
    if (input.slug !== undefined) {
      const slug = input.slug.trim().toLowerCase();
      validateSlug(slug);
      if (slug !== current.slug) {
        const [existingSlug] = await conn.execute(
          "SELECT id FROM products WHERE slug = ? AND id != ? LIMIT 1",
          [slug, cleanId]
        );
        if ((existingSlug as any[]).length > 0) {
          throw new ProductValidationError(`A product with slug '${slug}' already exists`, 409);
        }
      }
      fields.push("slug = ?");
      values.push(slug);
    }

    // Description update
    if (input.description !== undefined) {
      fields.push("description = ?");
      values.push(input.description.trim());
    }

    // Price update
    if (input.price !== undefined) {
      if (typeof input.price !== "number" || isNaN(input.price) || input.price < 0) {
        throw new ProductValidationError("Product price must be a valid non-negative number", 400);
      }
      const prevPrice = Number(current.price || 0);
      if (Math.abs(prevPrice - input.price) > 0.009) {
        await recordProductPriceChange(
          {
            productId: cleanId,
            previousPrice: prevPrice,
            newPrice: input.price,
            changeSource: "admin",
          },
          conn
        );
      }
      fields.push("price = ?");
      values.push(input.price);
    }

    // Compare at price update
    if (input.compareAtPrice !== undefined) {
      if (input.compareAtPrice !== null && (typeof input.compareAtPrice !== "number" || isNaN(input.compareAtPrice) || input.compareAtPrice < 0)) {
        throw new ProductValidationError("Compare at price must be non-negative or null", 400);
      }
      fields.push("compare_at_price = ?");
      values.push(input.compareAtPrice);
    }

    // Stock quantity update
    if (input.stockQuantity !== undefined) {
      if (typeof input.stockQuantity !== "number" || !Number.isInteger(input.stockQuantity) || input.stockQuantity < 0) {
        throw new ProductValidationError("Stock quantity must be a non-negative integer", 400);
      }
      fields.push("stock_quantity = ?");
      values.push(input.stockQuantity);
    }

    // Category ID update
    if (input.categoryId !== undefined) {
      if (input.categoryId !== null && input.categoryId.trim() !== "") {
        const catId = input.categoryId.trim();
        const [catRows] = await conn.execute(
          "SELECT id FROM categories WHERE id = ? OR slug = ? OR name = ? LIMIT 1",
          [catId, catId, catId]
        );
        if ((catRows as any[]).length === 0) {
          throw new ProductValidationError(`Referenced category '${catId}' does not exist`, 400);
        }
        fields.push("category_id = ?");
        values.push((catRows as any[])[0].id);
      } else {
        fields.push("category_id = NULL");
      }
    }

    // Featured toggle
    if (input.isFeatured !== undefined) {
      fields.push("is_featured = ?");
      values.push(input.isFeatured ? 1 : 0);
    }

    // Active toggle
    if (input.isActive !== undefined) {
      fields.push("is_active = ?");
      values.push(input.isActive ? 1 : 0);
    }

    // Has Colors toggle
    if (input.hasColors !== undefined && schemaCaps.productsHasHasColors) {
      fields.push("has_colors = ?");
      values.push(input.hasColors ? 1 : 0);
    }

    // COD Enabled toggle
    if (input.codEnabled !== undefined && schemaCaps.productsHasCodEnabled) {
      fields.push("cod_enabled = ?");
      values.push(input.codEnabled ? 1 : 0);
    }

    if (input.codFee !== undefined && schemaCaps.productsHasCodFee) {
      const parsedFee = input.codFee !== null && Number.isFinite(Number(input.codFee)) ? Number(input.codFee) : null;
      fields.push("cod_fee = ?");
      values.push(parsedFee);
    }

    if (input.dispatchLeadDays !== undefined && schemaCaps.productsHasDispatchLeadDays) {
      const parsedDays = Number(input.dispatchLeadDays);
      if (Number.isFinite(parsedDays)) {
        fields.push("dispatch_lead_days = ?");
        values.push(parsedDays);
      }
    }

    if (input.dispatchTimelineText !== undefined && schemaCaps.productsHasDispatchTimelineText) {
      fields.push("dispatch_timeline_text = ?");
      values.push(input.dispatchTimelineText?.trim() || null);
    }

    if (fields.length > 0) {
      values.push(cleanId);
      const updateSql = `UPDATE products SET ${fields.join(", ")} WHERE id = ?`;
      await conn.execute(updateSql, values);
    }

    // Sync Colors if provided
    if (input.colors !== undefined && Array.isArray(input.colors)) {
      if (input.colors.length > 12) {
        throw new ProductValidationError("Maximum 12 colors allowed per product", 400);
      }

      const [existingColorRows]: any = await conn.execute(
        "SELECT id, price_override FROM product_colors WHERE product_id = ?",
        [cleanId]
      );
      const existingColorIds = new Set<string>(existingColorRows.map((r: any) => String(r.id)));
      const existingColorPriceMap = new Map<string, number | null>(
        existingColorRows.map((r: any) => [
          String(r.id),
          r.price_override !== null && r.price_override !== undefined ? Number(r.price_override) : null,
        ])
      );
      const incomingColorIds = new Set<string>(input.colors.filter((c) => c.id).map((c) => String(c.id!)));

      // Handle removed colors safely without breaking historical orders, carts, variants, or reservations
      for (const oldId of Array.from(existingColorIds)) {
        if (!incomingColorIds.has(oldId)) {
          const [orderRefs]: any = await conn.execute(
            "SELECT id FROM order_items WHERE color_id = ? LIMIT 1",
            [oldId]
          );
          const [cartRefs]: any = await conn.execute(
            "SELECT id FROM cart_items WHERE color_id = ? LIMIT 1",
            [oldId]
          );
          const [variantRefs]: any = schemaCaps.variantsHasColorId
            ? await conn.execute(
                "SELECT id FROM product_variants WHERE color_id = ? LIMIT 1",
                [oldId]
              )
            : [[]];
          const [resRefs]: any = schemaCaps.stockReservationsHasColorId
            ? await conn.execute(
                "SELECT id FROM stock_reservations WHERE color_id = ? LIMIT 1",
                [oldId]
              )
            : [[]];
          if (orderRefs.length > 0 || cartRefs.length > 0 || variantRefs.length > 0 || resRefs.length > 0) {
            // Soft-deactivate to preserve historical integrity and dependent variants
            await conn.execute(
              "UPDATE product_colors SET is_active = 0, updated_at = NOW() WHERE id = ?",
              [oldId]
            );
          } else {
            await conn.execute("DELETE FROM product_colors WHERE id = ?", [oldId]);
          }
        }
      }

      // Upsert colors
      const seenNames = new Set<string>();
      const seenSlugs = new Set<string>();

      for (let i = 0; i < input.colors.length; i++) {
        const c = input.colors[i];
        if (!c.name || typeof c.name !== "string" || c.name.trim().length === 0) {
          throw new ProductValidationError("Color name is required", 400);
        }
        const colorName = c.name.trim();
        const normName = colorName.toLowerCase();
        if (seenNames.has(normName)) {
          throw new ProductValidationError(`Duplicate color name '${colorName}' within product`, 400);
        }
        seenNames.add(normName);

        const hex = validateHexColor(c.hex);
        const colorSlug = c.slug ? generateColorSlug(c.slug) : generateColorSlug(colorName);
        if (seenSlugs.has(colorSlug)) {
          throw new ProductValidationError(`Duplicate color slug '${colorSlug}' within product`, 400);
        }
        seenSlugs.add(colorSlug);

        const cStock =
          typeof c.stock === "number" && !isNaN(c.stock) ? Math.max(0, Math.floor(c.stock)) : 0;
        const cPrice =
          c.priceOverride !== undefined &&
          c.priceOverride !== null &&
          !isNaN(c.priceOverride) &&
          c.priceOverride >= 0
            ? c.priceOverride
            : null;

        const cSku = c.sku ? c.sku.trim().toUpperCase() : null;
        if (cSku) {
          const [existingSku] = await conn.execute(
            "SELECT id FROM product_colors WHERE sku = ? AND id != ? LIMIT 1",
            [cSku, c.id || ""]
          );
          if ((existingSku as any[]).length > 0) {
            throw new ProductValidationError(`Color SKU '${cSku}' already exists`, 409);
          }
        }

        const sortOrder = c.sortOrder !== undefined ? c.sortOrder : i;
        const cActive = c.isActive !== false ? 1 : 0;

        if (c.id && existingColorIds.has(c.id)) {
          // Check for price change on existing color
          const oldColorPrice = existingColorPriceMap.get(c.id);
          const baseProductPrice = input.price !== undefined ? input.price : Number(current.price || 0);
          const effectiveOldPrice =
            oldColorPrice !== null && oldColorPrice !== undefined ? oldColorPrice : Number(current.price || 0);
          const effectiveNewPrice = cPrice !== null && cPrice !== undefined ? cPrice : baseProductPrice;

          if (Math.abs(effectiveOldPrice - effectiveNewPrice) > 0.009) {
            await recordProductPriceChange(
              {
                productId: cleanId,
                colorId: c.id,
                previousPrice: effectiveOldPrice,
                newPrice: effectiveNewPrice,
                changeSource: "admin",
              },
              conn
            );
          }

          // Update existing
          await conn.execute(
            `UPDATE product_colors
             SET name = ?, slug = ?, hex = ?, sku = ?, stock = ?, price_override = ?,
                 sort_order = ?, is_active = ?, updated_at = NOW()
             WHERE id = ?`,
            [colorName, colorSlug, hex, cSku, cStock, cPrice, sortOrder, cActive, c.id]
          );
        } else {
          // Insert new color
          const newColorId = c.id?.trim() || crypto.randomUUID();
          await conn.execute(
            `INSERT INTO product_colors (
              id, product_id, name, slug, hex, sku, stock, reserved_stock,
              price_override, sort_order, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NOW(), NOW())`,
            [newColorId, cleanId, colorName, colorSlug, hex, cSku, cStock, cPrice, sortOrder, cActive]
          );
        }
      }
    }

    // Replace images if an images array was provided
    if (input.images !== undefined && Array.isArray(input.images)) {
      await conn.execute("DELETE FROM product_images WHERE product_id = ?", [cleanId]);
      for (let i = 0; i < input.images.length; i++) {
        const img = input.images[i];
        if (!img.storagePath || typeof img.storagePath !== "string") {
          throw new ProductValidationError("Each image must have a valid storagePath", 400);
        }
        const imgId = img.id?.trim() || crypto.randomUUID();
        const colorId = img.colorId?.trim() || null;
        const sortOrder = img.sortOrder !== undefined ? img.sortOrder : i;
        if (schemaCaps.productImagesHasColorId) {
          await conn.execute(
            "INSERT INTO product_images (id, product_id, color_id, storage_path, alt_text, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
            [imgId, cleanId, colorId, img.storagePath.trim(), img.altText?.trim() || null, sortOrder]
          );
        } else {
          await conn.execute(
            "INSERT INTO product_images (id, product_id, storage_path, alt_text, sort_order) VALUES (?, ?, ?, ?, ?)",
            [imgId, cleanId, img.storagePath.trim(), img.altText?.trim() || null, sortOrder]
          );
        }
      }
    }

    // Upsert variants safely if a variants array was provided
    if (input.variants !== undefined && Array.isArray(input.variants)) {
      const [productColorRows]: any = await conn.execute(
        "SELECT id FROM product_colors WHERE product_id = ?",
        [cleanId]
      );
      const validColorIds = new Set<string>(
        productColorRows.map((r: any) => String(r.id))
      );

      const [existingVariantRows]: any = await conn.execute(
        "SELECT id FROM product_variants WHERE product_id = ?",
        [cleanId]
      );
      const existingVariantIds = new Set<string>(
        existingVariantRows.map((r: any) => String(r.id))
      );

      const incomingVariantIds = new Set<string>();
      for (const v of input.variants) {
        const rawId = typeof v.id === "string" ? v.id.trim() : "";
        if (rawId.length > 0) {
          if (incomingVariantIds.has(rawId)) {
            throw new ProductValidationError(
              `Duplicate variant ID '${rawId}' provided in variants array`,
              400
            );
          }
          incomingVariantIds.add(rawId);
        }
      }

      // Reject any incoming variant ID that exists in the database but belongs to another product
      for (const incomingId of Array.from(incomingVariantIds)) {
        if (!existingVariantIds.has(incomingId)) {
          const [otherVarRows]: any = await conn.execute(
            "SELECT product_id FROM product_variants WHERE id = ? LIMIT 1",
            [incomingId]
          );
          if (otherVarRows.length > 0) {
            throw new ProductValidationError(
              `Variant ID '${incomingId}' already exists and belongs to another product`,
              409
            );
          }
        }
      }

      // Handle removed variants safely without breaking historical FK references
      for (const oldId of Array.from(existingVariantIds)) {
        if (!incomingVariantIds.has(oldId)) {
          const [orderRefs]: any = await conn.execute(
            "SELECT id FROM order_items WHERE variant_id = ? LIMIT 1",
            [oldId]
          );
          const [cartRefs]: any = await conn.execute(
            "SELECT id FROM cart_items WHERE variant_id = ? LIMIT 1",
            [oldId]
          );
          const [resRefs]: any = schemaCaps.stockReservationsHasVariantId
            ? await conn.execute(
                "SELECT id FROM stock_reservations WHERE variant_id = ? LIMIT 1",
                [oldId]
              )
            : [[]];
          const hasReservationRefs = resRefs.length > 0;

          if (orderRefs.length > 0 || cartRefs.length > 0 || hasReservationRefs) {
            // Soft-deactivate to preserve historical order, cart, and reservation references
            await conn.execute(
              "UPDATE product_variants SET is_active = 0, updated_at = NOW() WHERE id = ?",
              [oldId]
            );
          } else {
            await conn.execute("DELETE FROM product_variants WHERE id = ?", [oldId]);
          }
        }
      }

      const seenCombos = new Set<string>();
      for (const v of input.variants) {
        if (!v.name || typeof v.name !== "string" || v.name.trim().length === 0) {
          throw new ProductValidationError("Variant name is required", 400);
        }
        if (!v.sku || typeof v.sku !== "string" || v.sku.trim().length === 0) {
          throw new ProductValidationError("Variant SKU is required", 400);
        }
        const sku = v.sku.trim();
        const rawVarId = typeof v.id === "string" ? v.id.trim() : "";
        const cleanVarId = rawVarId.length > 0 ? rawVarId : null;

        const [existingSku] = await conn.execute(
          "SELECT id FROM product_variants WHERE sku = ? AND id != ? LIMIT 1",
          [sku, cleanVarId || ""]
        );
        if ((existingSku as any[]).length > 0) {
          throw new ProductValidationError(`Variant SKU '${sku}' already exists`, 409);
        }

        const vPrice = v.price !== undefined && v.price !== null ? v.price : null;
        if (vPrice !== null && (typeof vPrice !== "number" || isNaN(vPrice) || vPrice < 0)) {
          throw new ProductValidationError("Variant price must be non-negative or null", 400);
        }

        const vStock = v.stockQuantity !== undefined ? v.stockQuantity : 0;
        if (typeof vStock !== "number" || !Number.isInteger(vStock) || vStock < 0) {
          throw new ProductValidationError("Variant stock quantity must be a non-negative integer", 400);
        }

        // Validate colorId belongs to this product
        let colorId: string | null = null;
        if (v.colorId !== undefined && v.colorId !== null) {
          if (typeof v.colorId !== "string") {
            throw new ProductValidationError("Variant colorId must be a valid string", 400);
          }
          const cleanColorId = v.colorId.trim();
          if (cleanColorId.length > 0) {
            if (!validColorIds.has(cleanColorId)) {
              throw new ProductValidationError(
                `Referenced colorId '${cleanColorId}' does not belong to this product`,
                400
              );
            }
            colorId = cleanColorId;
          }
        }

        // Validate sizeName is bounded and trimmed
        let sizeName: string | null = null;
        if (v.sizeName !== undefined && v.sizeName !== null) {
          if (typeof v.sizeName !== "string") {
            throw new ProductValidationError("Variant size name must be a valid string", 400);
          }
          const cleanSizeName = v.sizeName.trim();
          if (cleanSizeName.length > 100) {
            throw new ProductValidationError(
              "Variant size name cannot exceed 100 characters",
              400
            );
          }
          if (cleanSizeName.length > 0) {
            sizeName = cleanSizeName;
          }
        }

        // Enforce combination uniqueness in memory
        if (colorId !== null || sizeName !== null) {
          const comboKey = `${colorId ?? "00000000-0000-0000-0000-000000000000"}::${(sizeName ?? "").toLowerCase()}`;
          if (seenCombos.has(comboKey)) {
            throw new ProductValidationError(
              `Duplicate variant combination '${v.name}' within product`,
              400
            );
          }
          seenCombos.add(comboKey);
        }

        if (cleanVarId && existingVariantIds.has(cleanVarId)) {
          const updateSets: string[] = [];
          const updateVals: any[] = [];
          if (schemaCaps.variantsHasColorId) {
            updateSets.push("color_id = ?");
            updateVals.push(colorId);
          }
          if (schemaCaps.variantsHasSizeName) {
            updateSets.push("size_name = ?");
            updateVals.push(sizeName);
          }
          updateSets.push("name = ?", "sku = ?", "price = ?", "stock_quantity = ?", "is_active = ?", "updated_at = NOW()");
          updateVals.push(v.name.trim(), sku, vPrice, vStock, v.isActive !== false ? 1 : 0, cleanVarId);
          await conn.execute(
            `UPDATE product_variants SET ${updateSets.join(", ")} WHERE id = ?`,
            updateVals
          );
        } else {
          const varId = cleanVarId || crypto.randomUUID();
          const insertCols = ["id", "product_id"];
          const insertVals: any[] = [varId, cleanId];
          if (schemaCaps.variantsHasColorId) {
            insertCols.push("color_id");
            insertVals.push(colorId);
          }
          if (schemaCaps.variantsHasSizeName) {
            insertCols.push("size_name");
            insertVals.push(sizeName);
          }
          insertCols.push("name", "sku", "price", "stock_quantity", "is_active");
          insertVals.push(v.name.trim(), sku, vPrice, vStock, v.isActive !== false ? 1 : 0);
          await conn.execute(
            `INSERT INTO product_variants (${insertCols.join(", ")}, created_at, updated_at) VALUES (${insertCols.map(() => "?").join(", ")}, NOW(), NOW())`,
            insertVals
          );
        }
      }
    }

    return true;
  });

  if (!exists) {
    return null;
  }

  return await findProductById(cleanId, true);
}

/**
 * Performs a safe soft deactivation of a product (sets is_active = 0).
 * Preserves historical orders and relational integrity.
 */
export async function deactivateProduct(id: string): Promise<boolean> {
  const cleanId = id?.trim();
  if (!cleanId) return false;

  const res = await query<any>(
    "UPDATE products SET is_active = 0 WHERE id = ?",
    [cleanId]
  );
  return Boolean(res && (res as any).affectedRows > 0);
}

/**
 * Queries real sales data from confirmed orders to return top-selling active products.
 * Falls back deterministically to featured and newest products.
 */
export async function findTrendingProducts(limit = 4): Promise<Product[]> {
  const safeLimit = Math.max(1, Math.min(limit, 24));

  const sql = `
    SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.description AS category_description,
           COALESCE(sales.total_sold, 0) AS total_sold
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    LEFT JOIN (
      SELECT oi.product_id, SUM(oi.quantity) AS total_sold
      FROM order_items oi
      INNER JOIN orders o ON oi.order_id = o.id
      WHERE o.payment_status = 'paid'
        AND o.status IN ('confirmed', 'processing', 'shipped', 'delivered')
      GROUP BY oi.product_id
    ) sales ON sales.product_id = p.id
    WHERE p.is_active = 1
    ORDER BY total_sold DESC, p.is_featured DESC, p.created_at DESC
    LIMIT ?
  `;

  const rows = await query<any[]>(sql, [safeLimit]);
  if (!rows || rows.length === 0) return [];

  const productIds = rows.map((r) => r.id);
  const placeholders = productIds.map(() => "?").join(",");

  const [imageRows, variantRows] = await Promise.all([
    query<any[]>(
      `SELECT * FROM product_images WHERE product_id IN (${placeholders}) ORDER BY sort_order ASC, created_at ASC`,
      productIds
    ),
    query<any[]>(
      `SELECT * FROM product_variants WHERE product_id IN (${placeholders}) ORDER BY created_at ASC`,
      productIds
    ),
  ]);

  const imagesByProduct = new Map<string, ProductImage[]>();
  (imageRows || []).forEach((img) => {
    const list = imagesByProduct.get(img.product_id) || [];
    list.push(toProductImage(img));
    imagesByProduct.set(img.product_id, list);
  });

  const variantsByProduct = new Map<string, ProductVariant[]>();
  (variantRows || []).forEach((v) => {
    const list = variantsByProduct.get(v.product_id) || [];
    list.push({
      id: v.id,
      productId: v.product_id,
      name: v.name,
      sku: v.sku,
      price: v.price !== null ? Number(v.price) : null,
      stockQuantity: Number(v.stock_quantity || 0),
      isActive: Boolean(v.is_active),
      createdAt: new Date(v.created_at),
      updatedAt: new Date(v.updated_at),
    });
    variantsByProduct.set(v.product_id, list);
  });

  const baseTrending = rows.map((row) => {
    const category: ProductCategoryInfo | null = row.category_id
      ? {
          id: row.category_id,
          name: row.category_name,
          slug: row.category_slug,
          description: row.category_description ?? null,
        }
      : null;

    return toProduct(
      row,
      category,
      imagesByProduct.get(row.id) || [],
      variantsByProduct.get(row.id) || []
    );
  });
  return attachRatingSummariesToProducts(baseTrending);
}

export {
  resolveAuthoritativeUnitPrice,
  resolveAuthoritativeEffectiveStock,
  resolveAuthoritativeItemFromDb,
  AuthoritativeResolverError,
  type AuthoritativeItemResolution,
} from "./variant-resolver";

function parseOptionalNullableNumber(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseOptionalPositiveNumber(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Normalizes camelCase / snake_case admin product create or patch payloads
 * without introducing NaN values on optional numeric fields.
 */
export function parseAdminProductMutationBody(
  body: Record<string, any>
): Omit<UpdateProductInput, never> {
  return {
    categoryId: body.categoryId !== undefined ? body.categoryId : body.category_id,
    name: body.name,
    slug: body.slug,
    description: body.description,
    price: body.price,
    compareAtPrice:
      body.compareAtPrice !== undefined ? body.compareAtPrice : body.compare_at_price,
    stockQuantity:
      body.stockQuantity !== undefined ? body.stockQuantity : body.stock_quantity,
    isFeatured: body.isFeatured !== undefined ? body.isFeatured : body.is_featured,
    isActive: body.isActive !== undefined ? body.isActive : body.is_active,
    hasColors: body.hasColors !== undefined ? body.hasColors : body.has_colors,
    codEnabled: body.codEnabled !== undefined ? body.codEnabled : body.cod_enabled,
    codFee: parseOptionalNullableNumber(
      body.codFee !== undefined ? body.codFee : body.cod_fee
    ),
    dispatchLeadDays: parseOptionalPositiveNumber(
      body.dispatchLeadDays !== undefined ? body.dispatchLeadDays : body.dispatch_lead_days
    ),
    dispatchTimelineText:
      body.dispatchTimelineText !== undefined
        ? body.dispatchTimelineText
        : body.dispatch_timeline_text,
    images: body.images,
    variants: body.variants,
    colors: body.colors,
  };
}
