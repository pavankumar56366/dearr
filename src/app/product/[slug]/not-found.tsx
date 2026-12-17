import { ProductNotFound } from "@/components/customer/product";

/**
 * Rendered when /product/[slug] calls notFound() for a missing or inactive
 * product. Reuses the existing storefront "Product Not Found" design while
 * Next.js sends a 404 status and a noindex robots tag.
 */
export default function ProductSlugNotFound() {
  return <ProductNotFound />;
}
