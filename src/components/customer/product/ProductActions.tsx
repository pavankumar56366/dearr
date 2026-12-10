"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CartIcon, HeartIcon, CheckIcon, SecureLockIcon } from "@/components/customer/Icons";
import ShareProductButton from "@/components/customer/ShareProductButton";
import { useAuth } from "@/context/AuthContext";
import { useWishlist } from "@/context/WishlistContext";

interface ProductActionsProps {
  productId?: string;
  productSlug?: string;
  productName: string;
  productDescription?: string | null;
  price: number;
  isOutOfStock?: boolean;
  hasVariants?: boolean;
  selectedVariantId?: string;
  isBuyingExternal?: boolean;
  onValidationError?: () => void;
  onAddToCart: () => Promise<void>;
  onBuyNow?: () => Promise<void> | void;
}

/**
 * ProductActions — Action buttons for product details:
 * - Buy Now (Primary CTA — direct isolated purchase checkout)
 * - Add to Cart (Secondary CTA — preserves cart workflow)
 * - Wishlist toggle & Product Share button
 */
export default function ProductActions({
  productId,
  productSlug,
  productName,
  productDescription,
  isOutOfStock = false,
  hasVariants = false,
  selectedVariantId,
  isBuyingExternal = false,
  onValidationError,
  onAddToCart,
  onBuyNow,
}: ProductActionsProps) {
  const router = useRouter();
  const { isLoggedIn } = useAuth();
  const { isWishlisted: checkIsWishlisted, toggleWishlist } = useWishlist();

  const isWishlisted = productId ? checkIsWishlisted(productId) : false;
  const [isWishlistLoading, setIsWishlistLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [buying, setBuying] = useState(false);
  const [cartSuccess, setCartSuccess] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const buyLockRef = useRef(false);
  const cartLockRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  const isBuying = buying || isBuyingExternal;
  const isBusy = adding || isBuying;

  const handleAddToCart = async () => {
    if (isOutOfStock || isBusy || cartLockRef.current) return;
    if (hasVariants && !selectedVariantId) {
      onValidationError?.();
      showToast("Please select a required size or option first.");
      return;
    }

    cartLockRef.current = true;
    setAdding(true);
    setCartSuccess(false);
    try {
      await onAddToCart();
      setCartSuccess(true);
      showToast(`Added "${productName}" to your cart!`);
      window.setTimeout(() => setCartSuccess(false), 2000);
    } catch (error) {
      onValidationError?.();
      showToast(error instanceof Error ? error.message : "Could not add to cart.");
    } finally {
      setAdding(false);
      cartLockRef.current = false;
    }
  };

  const handleBuyNow = async () => {
    if (isOutOfStock || isBusy || buyLockRef.current) return;
    if (hasVariants && !selectedVariantId) {
      onValidationError?.();
      showToast("Please select a required size or option first.");
      return;
    }

    buyLockRef.current = true;
    setBuying(true);
    try {
      if (onBuyNow) {
        await onBuyNow();
      } else {
        await onAddToCart();
        router.push(isLoggedIn ? "/checkout" : "/login?redirect=/checkout");
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not start direct checkout.");
    } finally {
      setBuying(false);
      buyLockRef.current = false;
    }
  };

  const handleWishlistToggle = async () => {
    if (!productId) {
      showToast("Unable to update wishlist for this item.");
      return;
    }

    if (!isLoggedIn) {
      showToast("Please sign in to save items to your wishlist");
      const redirect = productSlug ? `/product/${productSlug}` : "/wishlist";
      router.push(`/login?redirect=${encodeURIComponent(redirect)}`);
      return;
    }

    if (isWishlistLoading) return;
    setIsWishlistLoading(true);

    try {
      const willBeInWishlist = !isWishlisted;
      await toggleWishlist(productId);
      showToast(
        willBeInWishlist
          ? `Saved "${productName}" to your wishlist!`
          : `Removed "${productName}" from your wishlist`
      );
    } catch {
      showToast("Network error. Could not update wishlist.");
    } finally {
      setIsWishlistLoading(false);
    }
  };

  const needsSelection = !isOutOfStock && hasVariants && !selectedVariantId;

  return (
    <>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-full shadow-lg text-xs font-semibold animate-in fade-in slide-in-from-bottom-3 duration-200"
          style={{
            background: "var(--color-neutral-900)",
            color: "#FFFFFF",
            maxWidth: "90vw",
          }}
        >
          <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* In-Page Actions */}
      <div className="flex flex-col gap-3 pt-2">
        {/* Primary CTA: Buy Now (direct isolated checkout) */}
        <button
          type="button"
          id="btn-buy-now"
          disabled={isOutOfStock || isBusy}
          aria-busy={isBuying}
          onClick={handleBuyNow}
          className="btn-base w-full flex items-center justify-center gap-2 h-12 px-6 rounded-xl font-bold text-sm tracking-wide transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:opacity-55 disabled:cursor-not-allowed shadow-sm hover:shadow-md cursor-pointer"
          style={{
            background: isOutOfStock
              ? "var(--color-neutral-300)"
              : "var(--color-primary)",
            color: isOutOfStock
              ? "var(--color-neutral-600)"
              : "var(--color-neutral-900)",
          }}
        >
          {isBuying ? (
            <>
              <svg className="animate-spin h-4 w-4 text-neutral-900 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              <span>Starting Instant Checkout...</span>
            </>
          ) : isOutOfStock ? (
            <span>Currently Out of Stock</span>
          ) : needsSelection ? (
            <span>Select an Option to Buy Now</span>
          ) : (
            <>
              <SecureLockIcon size={16} />
              <span>Buy Now</span>
            </>
          )}
        </button>

        {/* Secondary CTA Row: Add to Cart + Wishlist + Share */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            id="btn-add-to-cart"
            disabled={isOutOfStock || isBusy}
            aria-busy={adding}
            onClick={handleAddToCart}
            className="btn-base flex-1 flex items-center justify-center gap-2 h-12 px-5 rounded-xl font-bold text-sm tracking-wide transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:opacity-55 disabled:cursor-not-allowed hover:bg-neutral-100 cursor-pointer"
            style={{
              background: cartSuccess
                ? "var(--color-success)"
                : isOutOfStock
                ? "var(--color-neutral-200)"
                : "var(--color-surface)",
              border: cartSuccess
                ? "2px solid var(--color-success)"
                : isOutOfStock
                ? "1px solid var(--color-neutral-300)"
                : "2px solid var(--color-primary)",
              color: cartSuccess
                ? "#FFFFFF"
                : isOutOfStock
                ? "var(--color-neutral-500)"
                : "var(--color-neutral-900)",
            }}
          >
            {cartSuccess ? (
              <>
                <CheckIcon size={18} />
                <span>Added to Cart!</span>
              </>
            ) : adding ? (
              <span>Adding to Cart...</span>
            ) : isOutOfStock ? (
              <span>Out of Stock</span>
            ) : needsSelection ? (
              <span>Select an Option</span>
            ) : (
              <>
                <CartIcon size={18} />
                <span>Add to Cart</span>
              </>
            )}
          </button>

          {/* Wishlist Toggle Button */}
          <button
            type="button"
            onClick={handleWishlistToggle}
            aria-label={isWishlisted ? "Remove from wishlist" : "Save to wishlist"}
            className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 hover:scale-105 active:scale-95 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
            style={{
              background: isWishlisted
                ? "rgba(192, 7, 7, 0.08)"
                : "var(--color-surface)",
              border: isWishlisted
                ? "1px solid rgba(192, 7, 7, 0.2)"
                : "1px solid var(--color-neutral-300)",
              color: isWishlisted ? "#C00707" : "var(--color-neutral-700)",
            }}
          >
            <HeartIcon
              size={20}
              fill={isWishlisted ? "#C00707" : "none"}
              stroke={isWishlisted ? "#C00707" : "currentColor"}
            />
          </button>

          {/* Share Button */}
          {productSlug && (
            <ShareProductButton
              productName={productName}
              productSlug={productSlug}
              description={productDescription}
              variant="action"
            />
          )}
        </div>
      </div>
    </>
  );
}
