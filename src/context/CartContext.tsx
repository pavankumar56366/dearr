"use client";

import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useCallback,
  useEffect,
} from "react";
import type { SampleProduct, SampleProductVariant } from "@/data/sample-products";
import { useAuth } from "./AuthContext";
import { getProductPrimaryImage } from "@/lib/product-image";

/**
 * CartItem — Models a single line item in the customer shopping cart.
 * Maps to MySQL schema: carts, cart_items (docs/5.SCHEMA(1).md §2.8 & §2.9).
 */
export interface CartItem {
  id: string; // cart item primary key (UUID in MySQL, composite in guest demo)
  productId: string;
  slug: string;
  name: string;
  image: string;
  category: string;
  price: number;
  compareAtPrice: number | null;
  quantity: number;
  stockQuantity: number;
  variantId?: string;
  variantName?: string;
  colorId?: string;
  colorName?: string;
  colorHex?: string;
  sku?: string;
  isActive: boolean;
  codEnabled?: boolean;
}

export interface CartTotalsState {
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
}

interface CartContextType {
  items: CartItem[];
  totalCount: number;
  subtotal: number;
  discount: number;
  total: number;
  hasUnavailableItems: boolean;
  isLoading: boolean;
  addItem: (
    product: SampleProduct | { id: string; name?: string; slug?: string; price?: number },
    quantity?: number,
    variant?: SampleProductVariant | { id: string; name?: string; price?: number | null; stockQuantity?: number },
    color?: { id: string; name: string; hex: string; sku?: string | null; image?: string | null }
  ) => Promise<void>;
  addBatchItems: (
    batch: Array<{
      product: SampleProduct | { id: string; name?: string; slug?: string; price?: number };
      quantity: number;
      variant?: { id: string; name?: string; price?: number | null; stockQuantity?: number };
      color?: { id: string; name: string; hex: string; sku?: string | null; image?: string | null };
    }>
  ) => Promise<void>;
  updateQuantity: (itemId: string, newQuantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: () => Promise<void>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);


function mapApiCartItem(item: any): CartItem {
  const finalPrice =
    item.pricing?.finalUnitPrice !== undefined
      ? item.pricing.finalUnitPrice
      : item.pricing?.unitPrice ?? 0;

  const originalPrice = item.pricing?.originalUnitPrice ?? finalPrice;
  const resolvedImage = item.color?.image || getProductPrimaryImage(item.product);

  return {
    id: item.id,
    productId: item.productId,
    slug: item.product?.slug || `product-${item.productId}`,
    name: item.product?.name || "Product",
    image: resolvedImage,
    category: item.product?.category || "3D Printing",
    price: finalPrice,
    compareAtPrice: originalPrice > finalPrice ? originalPrice : null,
    quantity: Number(item.quantity || 1),
    stockQuantity: Number(item.stock?.stockQuantity ?? 0),
    variantId: item.variantId || undefined,
    variantName: item.variant?.name || undefined,
    colorId: item.colorId || item.color?.id || undefined,
    colorName: item.color?.name || undefined,
    colorHex: item.color?.hex || undefined,
    sku: item.variant?.sku || item.color?.sku || undefined,
    isActive: Boolean(
      item.product?.isActive &&
        (item.color ? item.color.isActive : true) &&
        (item.variant ? item.variant.isActive : true) &&
        item.stock?.available
    ),
    codEnabled: Boolean(item.product?.codEnabled !== undefined ? item.product.codEnabled : true),
  };
}

const GUEST_CART_KEY = "dearr_guest_cart";

function getStoredGuestCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(GUEST_CART_KEY) || localStorage.getItem(GUEST_CART_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

function storeGuestCart(items: CartItem[]) {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(items);
    sessionStorage.setItem(GUEST_CART_KEY, serialized);
    localStorage.setItem(GUEST_CART_KEY, serialized);
  } catch {}
}

function clearStoredGuestCart() {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(GUEST_CART_KEY);
    localStorage.removeItem(GUEST_CART_KEY);
  } catch {}
}

function appendGuestItem(
  previous: CartItem[],
  ...[product, quantity = 1, variant, color]: Parameters<CartContextType["addItem"]>
): CartItem[] {
  const sampleProd = product as SampleProduct;
  const effectiveStock = variant?.stockQuantity ?? sampleProd.stockQuantity ?? 10;
  const effectivePrice = variant?.price ?? sampleProd.price ?? 0;
  const variantKey =
    color && variant
      ? `color-${color.id}-var-${variant.id}`
      : color
      ? `color-${color.id}`
      : variant
      ? `var-${variant.id}`
      : "default";
  const compositeId = `${product.id}-${variantKey}`;

  const existingIndex = previous.findIndex((item) => item.id === compositeId);
  const nextQuantity = (previous[existingIndex]?.quantity ?? 0) + quantity;
  if (!Number.isInteger(quantity) || quantity < 1 || nextQuantity > Math.min(effectiveStock, 10)) {
    throw new Error(`You can add up to ${Math.min(effectiveStock, 10)} of this item in total.`);
  }
  if (existingIndex > -1) {
    const existing = previous[existingIndex];
    const updated = [...previous];
    updated[existingIndex] = { ...existing, quantity: nextQuantity };
    return updated;
  }

  const newItem: CartItem = {
    id: compositeId,
    productId: product.id,
    slug: sampleProd.slug || `product-${product.id}`,
    name: sampleProd.name || "Product",
    image: color?.image || sampleProd.image || "/product-samples/1.jpeg",
    category: sampleProd.category || "3D Printing",
    price: effectivePrice,
    compareAtPrice: sampleProd.compareAtPrice ?? null,
    quantity,
    stockQuantity: effectiveStock,
    variantId: variant?.id,
    variantName: variant?.name,
    colorId: color?.id,
    colorName: color?.name,
    colorHex: color?.hex,
    sku: (variant as any)?.sku || color?.sku,
    isActive: true,
    codEnabled: sampleProd.codEnabled !== undefined ? Boolean(sampleProd.codEnabled) : true,
  };
  return [newItem, ...previous];
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { isLoggedIn, isLoading: isAuthLoading } = useAuth();

  const [items, setItems] = useState<CartItem[]>([]);
  const [serverTotals, setServerTotals] = useState<CartTotalsState | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const hasMergedRef = React.useRef(false);

  const [guestReady, setGuestReady] = useState(false);
  const guestItemsRef = React.useRef<CartItem[]>([]);
  const commitGuestCart = useCallback((next: CartItem[]) => {
    guestItemsRef.current = next;
    storeGuestCart(next);
    setItems(next);
  }, []);
  const refreshVersion = React.useRef(0);

  // Load guest cart on initial mount if unauthenticated
  useEffect(() => {
    if (!isLoggedIn && !isAuthLoading) {
      guestItemsRef.current = getStoredGuestCart();
      setItems(guestItemsRef.current);
      setServerTotals(null);
      setGuestReady(true);
    } else {
      setGuestReady(false);
    }
  }, [isLoggedIn, isAuthLoading]);

  // Synchronize cart with API when customer is authenticated
  const refreshCart = useCallback(async () => {
    if (!isLoggedIn) {
      setServerTotals(null);
      return;
    }

    const version = ++refreshVersion.current;
    try {
      setIsLoading(true);
      const res = await fetch("/api/cart", {
        method: "GET",
        headers: { "Cache-Control": "no-cache" },
        credentials: "same-origin",
      });

      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.cart && refreshVersion.current === version) {
          const mapped = (data.cart.items || []).map(mapApiCartItem);
          setItems(mapped);
          setServerTotals(data.cart.totals);
        }
      }
    } catch {
      // Keep previous state on network failure
    } finally {
      setIsLoading(false);
    }
  }, [isLoggedIn]);

  // Handle Login State: Merge guest cart items into database cart on login
  useEffect(() => {
    if (isAuthLoading) return;

    if (isLoggedIn) {
      if (!hasMergedRef.current) {
        hasMergedRef.current = true;
        (async () => {
          // Check for any guest items in state or storage
          const guestItems = getStoredGuestCart();
          let remaining = [...guestItems];
          if (guestItems.length > 0) {
            for (const guestItem of guestItems) {
              const productId = guestItem.productId || (guestItem as any).id;
              if (productId) {
                try {
                  const response = await fetch("/api/cart/items", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({
                      productId,
                      variantId: guestItem.variantId || null,
                      colorId: guestItem.colorId || null,
                      quantity: guestItem.quantity || 1,
                    }),
                  });
                  if (response.ok) {
                    remaining = remaining.filter(item => item !== guestItem);
                    if (remaining.length) storeGuestCart(remaining);
                    else clearStoredGuestCart();
                  }
                } catch {
                  // Retain unconfirmed items for a later sign-in.
                }
              }
            }
          }
          await refreshCart();
        })();
      } else {
        refreshCart();
      }
    } else {
      hasMergedRef.current = false;
    }
  }, [isLoggedIn, isAuthLoading, refreshCart]);

  // Decimal-safe subtotal calculation (rounded to 2 decimal places)
  const subtotal = useMemo(() => {
    if (serverTotals) return serverTotals.subtotal;
    const rawTotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    return Math.round(rawTotal * 100) / 100;
  }, [items, serverTotals]);

  const discount = useMemo(() => {
    if (serverTotals) return serverTotals.discount;
    return 0;
  }, [serverTotals]);

  const total = useMemo(() => {
    if (serverTotals) return serverTotals.total;
    return subtotal;
  }, [serverTotals, subtotal]);

  // Total quantity count across all items
  const totalCount = useMemo(() => {
    return items.reduce((count, item) => count + item.quantity, 0);
  }, [items]);

  // Check if any item in cart is out-of-stock or deactivated
  const hasUnavailableItems = useMemo(() => {
    return items.some((item) => !item.isActive || item.stockQuantity < item.quantity || item.stockQuantity <= 0);
  }, [items]);

  const addItem = useCallback(
    async (
      product: SampleProduct | { id: string; name?: string; slug?: string; price?: number },
      quantity: number = 1,
      variant?: SampleProductVariant | { id: string; name?: string; price?: number | null; stockQuantity?: number },
      color?: { id: string; name: string; hex: string; sku?: string | null; image?: string | null }
    ) => {
      if (isAuthLoading || (!isLoggedIn && !guestReady)) throw new Error("Your cart is loading. Please try again.");
      if (isLoggedIn) {
        try {
          const res = await fetch("/api/cart/items", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              productId: product.id,
              variantId: variant?.id || null,
              colorId: color?.id || null,
              quantity,
            }),
          });
          const data = await res.json();
          if (res.ok && data.ok && data.cart) {
            refreshVersion.current++;
            setItems((data.cart.items || []).map(mapApiCartItem));
            setServerTotals(data.cart.totals);
            return;
          }
          throw new Error(data?.error || "Could not update your cart. Please try again.");
        } catch (err: any) {
          throw err;
        }
      }

      commitGuestCart(appendGuestItem(guestItemsRef.current, product, quantity, variant, color));
    },
    [isLoggedIn, isAuthLoading, guestReady, commitGuestCart]
  );

  const addBatchItems = useCallback(
    async (
      batch: Array<{
        product: SampleProduct | { id: string; name?: string; slug?: string; price?: number };
        quantity: number;
        variant?: { id: string; name?: string; price?: number | null; stockQuantity?: number };
        color?: { id: string; name: string; hex: string; sku?: string | null; image?: string | null };
      }>
    ) => {
      if (!batch || batch.length === 0) return;

      if (isAuthLoading || (!isLoggedIn && !guestReady)) throw new Error("Your cart is loading. Please try again.");
      if (isLoggedIn) {
        try {
          const res = await fetch("/api/cart/items", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              items: batch.map((it) => ({
                productId: it.product.id,
                variantId: it.variant?.id || null,
                colorId: it.color?.id || null,
                quantity: it.quantity,
              })),
            }),
          });
          const data = await res.json();
          if (res.ok && data.ok && data.cart) {
            refreshVersion.current++;
            setItems((data.cart.items || []).map(mapApiCartItem));
            setServerTotals(data.cart.totals);
            return;
          }
          throw new Error(data?.error || "Could not update your cart. Please try again.");
        } catch (err: any) {
          throw err;
        }
      }

      const next = batch.reduce((cart, item) =>
        appendGuestItem(cart, item.product, item.quantity, item.variant, item.color), guestItemsRef.current);
      commitGuestCart(next);
    },
    [isLoggedIn, isAuthLoading, guestReady, commitGuestCart]
  );

  const updateQuantity = useCallback(
    async (itemId: string, newQuantity: number) => {
      if (isLoggedIn) {
        try {
          const res = await fetch(`/api/cart/items/${itemId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ quantity: newQuantity }),
          });
          const data = await res.json();
          if (res.ok && data.ok && data.cart) {
            refreshVersion.current++;
            setItems((data.cart.items || []).map(mapApiCartItem));
            setServerTotals(data.cart.totals);
            return;
          }
          throw new Error(data?.error || "Could not update your cart. Please try again.");
        } catch (err: any) {
          throw err;
        }
      }

      // Guest / Demo Fallback
      commitGuestCart(guestItemsRef.current.map((item) => {
          if (item.id === itemId) {
            const bounded = Math.max(1, Math.min(newQuantity, item.stockQuantity || 1));
            return { ...item, quantity: bounded };
          }
          return item;
      }));
    },
    [isLoggedIn, commitGuestCart]
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      if (isLoggedIn) {
        try {
          const res = await fetch(`/api/cart/items/${itemId}`, {
            method: "DELETE",
            credentials: "same-origin",
          });
          const data = await res.json();
          if (res.ok && data.ok && data.cart) {
            refreshVersion.current++;
            setItems((data.cart.items || []).map(mapApiCartItem));
            setServerTotals(data.cart.totals);
            return;
          }
        } catch {
          // Fallback to local filtering
        }
      }

      if (isLoggedIn) await refreshCart();
      else commitGuestCart(guestItemsRef.current.filter(item => item.id !== itemId));
    },
    [isLoggedIn, commitGuestCart, refreshCart]
  );

  const clearCart = useCallback(async () => {
    if (isLoggedIn) {
      try {
        const res = await fetch("/api/cart", {
          method: "DELETE",
          credentials: "same-origin",
        });
        const data = await res.json();
        if (res.ok && data.ok && data.cart) {
          setItems([]);
          setServerTotals(data.cart.totals);
          return;
        }
      } catch {
        // Fallback to local clear
      }
    }

    if (isLoggedIn) await refreshCart();
    else commitGuestCart([]);
    setServerTotals(null);
  }, [isLoggedIn, commitGuestCart, refreshCart]);

  const value = useMemo(
    () => ({
      items,
      totalCount,
      subtotal,
      discount,
      total,
      hasUnavailableItems,
      isLoading,
      addItem,
      addBatchItems,
      updateQuantity,
      removeItem,
      clearCart,
      refreshCart,
    }),
    [
      items,
      totalCount,
      subtotal,
      discount,
      total,
      hasUnavailableItems,
      isLoading,
      addItem,
      addBatchItems,
      updateQuantity,
      removeItem,
      clearCart,
      refreshCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
