"use client";

import { useState, useRef, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { HeartIcon, CartIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/customer/Icons";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { useWishlist } from "@/context/WishlistContext";
import { getProductGalleryImages, getProductPrimaryImage, isUploadPath } from "@/lib/product-image";

import { hasCatalogStock, type CatalogAvailability } from "@/lib/catalog-availability";

export interface ProductCardInput extends CatalogAvailability {
  id: string;
  name: string;
  slug: string;
  price: number;
  compareAtPrice?: number | null;
  stockQuantity?: number;
  isActive?: boolean;
  isFeatured?: boolean;
  image?: string;
  images?: Array<{ url?: string; storagePath?: string; altText?: string | null } | string>;
  category?: string | { id?: string; name: string; slug?: string } | null;
  hasColors?: boolean;
}

/**
 * ProductCard — Single 3D printed product card used in storefront grids.
 * Design Ref: docs/4.DESIGN(1) (1).md §5.5 (Cards)
 *
 * Surface: White, Radius: 16px, Shadow: Soft, Padding: 16px
 * Shows: actual product photo, discount badge, out-of-stock state,
 * wishlist toggle, product name, price, original price, Add to Cart.
 */
interface ProductCardProps {
  product: ProductCardInput;
  compact?: boolean;
}

export default function ProductCard({ product, compact = false }: ProductCardProps) {
  const { addItem } = useCart();
  const [isAdded, setIsAdded] = useState(false);

  const [adding, setAdding] = useState(false);
  const [cartError, setCartError] = useState("");
  const needsOptions = product.requiresOptions || product.hasColors || product.variants?.some((variant: { isActive: boolean }) => variant.isActive);
  const displayImage = getProductPrimaryImage(product);
  const galleryImages = useMemo(() => {
    const imgs = Array.from(new Set(getProductGalleryImages(product, displayImage)));
    return imgs.length > 0 ? imgs : [displayImage];
  }, [product, displayImage]);
  const hasMultipleImages = galleryImages.length > 1;
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const swipeStartX = useRef<number | null>(null);
  const swipeMoved = useRef(false);

  const handleSlideStep = (e: React.MouseEvent, delta: number) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveImageIdx((prev) => (prev + delta + galleryImages.length) % galleryImages.length);
  };

  const handleCardTouchStart = (e: React.TouchEvent) => {
    if (!hasMultipleImages || e.targetTouches.length !== 1) return;
    swipeStartX.current = e.targetTouches[0].clientX;
    swipeMoved.current = false;
    setIsSwiping(true);
  };

  const handleCardTouchMove = (e: React.TouchEvent) => {
    if (!isSwiping || swipeStartX.current === null) return;
    const dx = e.targetTouches[0].clientX - swipeStartX.current;
    if (Math.abs(dx) > 8) swipeMoved.current = true;
    setDragOffsetPx(dx);
  };

  const handleCardTouchEnd = () => {
    if (!isSwiping) return;
    if (Math.abs(dragOffsetPx) > 30) {
      if (dragOffsetPx < 0) {
        setActiveImageIdx((prev) => (prev + 1) % galleryImages.length);
      } else {
        setActiveImageIdx((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
      }
    }
    swipeStartX.current = null;
    setDragOffsetPx(0);
    setIsSwiping(false);
  };

  const categoryName =
    typeof product.category === "object" && product.category !== null
      ? product.category.name
      : product.category || "3D Printing";

  const isOutOfStock = !hasCatalogStock(product);

  const compareAt =
    product.compareAtPrice !== null && product.compareAtPrice !== undefined
      ? Number(product.compareAtPrice)
      : null;
  const currentPrice = Number(product.price);

  const hasDiscount = compareAt !== null && compareAt > currentPrice;
  const discountPercent = hasDiscount
    ? Math.round(((compareAt - currentPrice) / compareAt) * 100)
    : null;

  const { isLoggedIn } = useAuth();
  const router = useRouter();
  const { isWishlisted: checkIsWishlisted, toggleWishlist } = useWishlist();
  const isWishlisted = checkIsWishlisted(product.id);
  const [isWishlistLoading, setIsWishlistLoading] = useState(false);

  const handleWishlistClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!isLoggedIn) {
      router.push(`/login?redirect=${encodeURIComponent(`/product/${product.slug}`)}`);
      return;
    }

    if (isWishlistLoading) return;
    setIsWishlistLoading(true);

    try {
      await toggleWishlist(product.id);
    } catch {
      // Handled in context
    } finally {
      setIsWishlistLoading(false);
    }
  };

  return (
    <article
      className="interactive-card group relative flex flex-col rounded-2xl overflow-hidden transition-all duration-200 hover:shadow-lg"
      style={{
        background: "var(--color-surface)",
        border: "1px solid var(--color-neutral-100)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      {/* Image Area */}
      <div
        className="relative aspect-square w-full overflow-hidden bg-[#f4f7f2] touch-pan-y"
        onTouchStart={handleCardTouchStart}
        onTouchMove={handleCardTouchMove}
        onTouchEnd={handleCardTouchEnd}
        onTouchCancel={() => {
          swipeStartX.current = null;
          setDragOffsetPx(0);
          setIsSwiping(false);
        }}
      >
        <Link
          href={`/product/${product.slug}`}
          onClick={(e) => {
            if (swipeMoved.current) {
              e.preventDefault();
              swipeMoved.current = false;
            }
          }}
          className="absolute inset-0 focus-visible:outline-offset-[-3px]"
          aria-label={`View ${product.name}`}
        >
          {hasMultipleImages ? (
            <div
              className="flex h-full w-full will-change-transform"
              style={{
                transform: `translate3d(calc(-${activeImageIdx * 100}% + ${dragOffsetPx}px), 0, 0)`,
                transition: isSwiping ? "none" : "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {galleryImages.map((imgUrl, idx) => (
                <div key={`${imgUrl}-${idx}`} className="relative h-full w-full shrink-0">
                  <Image
                    src={imgUrl}
                    alt={`${product.name} — view ${idx + 1}`}
                    fill
                    unoptimized={isUploadPath(imgUrl)}
                    sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                    className={`object-cover transition-transform duration-300 group-hover:scale-105 ${
                      isOutOfStock ? "opacity-75 grayscale-30" : ""
                    }`}
                    priority={false}
                  />
                </div>
              ))}
            </div>
          ) : (
            <Image
              src={displayImage}
              alt={product.name}
              fill
              unoptimized={isUploadPath(displayImage)}
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className={`object-cover transition-transform duration-300 group-hover:scale-105 ${
                isOutOfStock ? "opacity-75 grayscale-30" : ""
              }`}
              priority={false}
            />
          )}
        </Link>

        {/* Card Image Swipe Controls & Dots (when product has multiple images) */}
        {hasMultipleImages && (
          <>
            <button
              type="button"
              onClick={(e) => handleSlideStep(e, -1)}
              aria-label={`Previous photo of ${product.name}`}
              className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full items-center justify-center bg-white/90 text-neutral-800 shadow-sm opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-white transition-all cursor-pointer"
            >
              <ChevronLeftIcon size={14} />
            </button>
            <button
              type="button"
              onClick={(e) => handleSlideStep(e, 1)}
              aria-label={`Next photo of ${product.name}`}
              className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full items-center justify-center bg-white/90 text-neutral-800 shadow-sm opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-white transition-all cursor-pointer"
            >
              <ChevronRightIcon size={14} />
            </button>
            <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 rounded-full bg-black/35 px-2 py-1 backdrop-blur-xs">
              {galleryImages.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    idx === activeImageIdx ? "w-3.5 bg-white" : "w-1.5 bg-white/60"
                  }`}
                />
              ))}
            </div>
          </>
        )}

        {/* Badges Overlay */}
        {!compact && <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-col gap-1.5 z-10">
          {isOutOfStock ? (
            <span
              className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider shadow-sm"
              style={{
                background: "#E53E3E",
                color: "#FFFFFF",
              }}
            >
              Out of Stock
            </span>
          ) : (
            <>
              {hasDiscount && (
                <span
                  className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider shadow-sm"
                  style={{
                    background: "var(--color-secondary)",
                    color: "var(--color-neutral-900)",
                  }}
                >
                  {discountPercent}% Off
                </span>
              )}

            </>
          )}
        </div>}

        {/* Wishlist Button */}
        <button
          type="button"
          onClick={handleWishlistClick}
          aria-pressed={isWishlisted}
          className="wishlist-toggle absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 z-10 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 hover:scale-110 shadow-sm cursor-pointer"
          style={{
            background: isWishlisted ? "rgba(255,255,255,0.98)" : "rgba(255,255,255,0.92)",
            backdropFilter: "blur(4px)",
          }}
          aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
        >
          <HeartIcon
            size={16}
            style={{ color: isWishlisted ? "#C00707" : "var(--color-neutral-500)" }}
            fill={isWishlisted ? "#C00707" : "none"}
            stroke={isWishlisted ? "#C00707" : "currentColor"}
          />
        </button>
      </div>

      {/* Product Info */}
      <div className={compact ? "flex flex-1 flex-col gap-1 p-2" : "flex flex-col gap-1.5 p-3.5 sm:p-4 flex-1"}>
        {/* Category */}
        {!compact && <span
          className="text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: "var(--color-neutral-500)" }}
        >
          {categoryName}
        </span>}

        {/* Product Name */}
        <Link
          href={`/product/${product.slug}`}
          className="text-sm sm:text-[15px] font-bold leading-snug hover:underline line-clamp-2"
          style={{ color: "var(--color-neutral-900)" }}
        >
          {product.name}
        </Link>


        {/* Price */}
        <div className={compact ? "mt-auto pt-1" : "flex flex-wrap items-baseline gap-x-2 mt-auto pt-1"}>
          <span
            className="text-base sm:text-lg font-bold"
            style={{ color: "var(--color-neutral-900)" }}
          >
            ₹{currentPrice.toLocaleString("en-IN")}
          </span>
          {hasDiscount && !compact && (
            <span
              className="text-xs line-through"
              style={{ color: "var(--color-neutral-500)" }}
            >
              ₹{compareAt!.toLocaleString("en-IN")}
            </span>
          )}
        </div>

        {/* Add to Cart / Out of Stock Button */}
        <button
          type="button"
          disabled={isOutOfStock || adding}
          aria-label={isOutOfStock ? "Out of stock" : needsOptions ? `Choose options for ${product.name}` : `Add ${product.name} to cart`}
          onClick={async () => {
            if (needsOptions) {
              router.push(`/product/${product.slug}`);
              return;
            }
            setAdding(true);
            setCartError("");
            try {
              await addItem({ ...product, image: displayImage, category: categoryName }, 1);
              setIsAdded(true);
              setTimeout(() => setIsAdded(false), 2000);
            } catch (error) {
              setCartError(error instanceof Error ? error.message : "Could not add to cart. Try again.");
            } finally {
              setAdding(false);
            }
          }}
          className={`btn-base ${compact ? "self-end w-9" : "w-full mt-2.5"} text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
            isOutOfStock
              ? "cursor-not-allowed opacity-60"
              : isAdded
              ? "text-white"
              : "btn-primary hover:opacity-95"
          }`}
          style={{
            height: "40px",
            borderRadius: "10px",
            ...(isOutOfStock
              ? {
                  background: "var(--color-neutral-200)",
                  color: "var(--color-neutral-600)",
                  border: "1px solid var(--color-neutral-300)",
                }
              : isAdded
              ? {
                  background: "var(--color-success)",
                  color: "#FFFFFF",
                }
              : {}),
          }}
        >
          {compact && !isOutOfStock ? (isAdded ? <CheckIcon size={16} /> : <CartIcon size={16} />) : isAdded ? (
            <>
              <CheckIcon size={14} />
              <span>Added!</span>
            </>
          ) : isOutOfStock ? (
            "Out of Stock"
          ) : (
            needsOptions ? "Choose options" : "Add to Cart"
          )}
        </button>
        {cartError && <span role="status" className="text-xs">{cartError}</span>}
      </div>
    </article>
  );
}
