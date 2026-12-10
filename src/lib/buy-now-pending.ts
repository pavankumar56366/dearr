"use client";

export interface PendingBuyNowItem {
  productId: string;
  colorId?: string | null;
  variantId?: string | null;
  quantity: number;
}

export interface PendingBuyNowSelection {
  productId: string;
  productSlug: string;
  items: PendingBuyNowItem[];
  activeColorId?: string | null;
  selectedVariantId?: string | null;
  singleQuantity?: number;
  createdAt: number;
}

const STORAGE_KEY = "dearr_pending_buy_now";
const TTL_MS = 30 * 60 * 1000;

export function savePendingBuyNow(selection: Omit<PendingBuyNowSelection, "createdAt">): void {
  if (typeof window === "undefined") return;
  try {
    const payload: PendingBuyNowSelection = {
      ...selection,
      createdAt: Date.now(),
    };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Graceful no-op in restricted storage environments
  }
}

export function peekPendingBuyNowForProduct(productSlugOrId?: string | null): PendingBuyNowSelection | null {
  if (typeof window === "undefined" || !productSlugOrId) return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingBuyNowSelection;
    if (!parsed || typeof parsed.createdAt !== "number") return null;
    if (Date.now() - parsed.createdAt > TTL_MS) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    const cleanTarget = productSlugOrId.trim().toLowerCase();
    const matchesSlug = parsed.productSlug?.toLowerCase() === cleanTarget;
    const matchesId = parsed.productId?.toLowerCase() === cleanTarget;
    if (!matchesSlug && !matchesId) return null;
    if (!Array.isArray(parsed.items) || parsed.items.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingBuyNow(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Graceful no-op
  }
}
