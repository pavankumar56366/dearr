export interface CatalogAvailability {
  isActive?: boolean;
  stockQuantity?: number;
  hasColors?: boolean;
  requiresOptions?: boolean;
  variants?: Array<{ isActive: boolean; stockQuantity?: number }>;
  colors?: Array<{ isActive: boolean; availableStock: number }>;
}

export function hasCatalogStock(product: CatalogAvailability) {
  if (product.isActive === false) return false;
  if (product.variants?.length) {
    return product.variants.some(v => v.isActive && (v.stockQuantity ?? 0) > 0);
  }
  if (product.colors?.length && product.hasColors) {
    return product.colors.some(c => c.isActive && c.availableStock > 0);
  }
  // Related-product summaries omit option inventory. Open the product to choose.
  return product.requiresOptions || (product.stockQuantity ?? 0) > 0;
}
