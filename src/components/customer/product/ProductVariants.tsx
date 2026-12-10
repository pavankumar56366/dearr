"use client";

export interface ProductVariantItem {
  id: string;
  name: string;
  sku?: string;
  price?: number | null;
  stockQuantity: number;
  isActive?: boolean;
  colorId?: string | null;
  sizeName?: string | null;
}

interface ProductVariantsProps {
  variants?: ProductVariantItem[];
  selectedVariantId?: string;
  onSelectVariant: (variantId: string) => void;
  disabled?: boolean;
  label?: string;
  hasError?: boolean;
  errorMessage?: string | null;
}

/**
 * ProductVariants — Reusable variant selector component.
 * Architecture matches MySQL schema: product_variants (id, name, sku, price, stock_quantity, is_active).
 *
 * NOTE: If no variants are provided or variants list is empty,
 * this component renders null cleanly without inventing live-looking fake options.
 */
export default function ProductVariants({
  variants,
  selectedVariantId,
  onSelectVariant,
  disabled = false,
  label = "Select Option",
  hasError = false,
  errorMessage = null,
}: ProductVariantsProps) {
  // If product does not have variants defined, render nothing
  if (!variants || variants.length === 0) {
    return null;
  }

  return (
    <div
      className={`flex flex-col gap-2.5 rounded-2xl transition-all ${
        hasError ? "p-3 -m-1 bg-red-50/60 ring-2 ring-error/80" : ""
      }`}
    >
      <label
        className="text-xs font-bold uppercase tracking-wider"
        style={{ color: hasError ? "var(--color-error)" : "var(--color-neutral-700)" }}
      >
        {label}
      </label>

      <div
        className="flex flex-wrap gap-2"
        role="radiogroup"
        aria-label={label}
        aria-invalid={hasError}
      >
        {variants.map((v) => {
          const isSelected = selectedVariantId === v.id;
          const isInactive = v.isActive === false;
          const isOutOfStock = !isInactive && v.stockQuantity <= 0;
          const isAvailable = !isInactive && !isOutOfStock;
          const displayName = v.sizeName?.trim() || v.name;

          return (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled || isInactive}
              onClick={() => {
                if (!isInactive) {
                  onSelectVariant(v.id);
                }
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-150 focus:outline-none cursor-pointer disabled:cursor-not-allowed"
              style={{
                background: isSelected
                  ? "rgba(162, 203, 139, 0.18)"
                  : "var(--color-surface)",
                border: isSelected
                  ? "2px solid var(--color-primary)"
                  : "1px solid var(--color-neutral-300)",
                color: isSelected
                  ? "var(--color-neutral-900)"
                  : isAvailable
                  ? "var(--color-neutral-700)"
                  : "var(--color-neutral-400)",
                opacity: isInactive ? 0.45 : 1,
                boxShadow: isSelected
                  ? "0 0 0 2px rgba(162, 203, 139, 0.2)"
                  : "none",
              }}
            >
              <span>{displayName}</span>
              {isInactive ? (
                <span className="ml-1.5 text-[10px] text-neutral-400 font-normal">
                  (Unavailable)
                </span>
              ) : isOutOfStock ? (
                <span className="ml-1.5 text-[10px] text-red-500 font-normal">
                  (Out of Stock)
                </span>
              ) : null}
              {v.price !== undefined && v.price !== null && (
                <span className="ml-1.5 opacity-80">
                  (₹{Number(v.price).toLocaleString("en-IN")})
                </span>
              )}
            </button>
          );
        })}
      </div>
      {hasError && errorMessage && (
        <p role="alert" className="text-xs font-semibold" style={{ color: "var(--color-error)" }}>
          {errorMessage}
        </p>
      )}
    </div>
  );
}
