"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import {
  AccountShell,
  AccountOverview,
  OrderHistory,
} from "@/components/customer/account";
import type { DemoOrder } from "@/lib/order-model";
import { normalizeImageUrl } from "@/lib/product-image";

interface ApiOrderPreviewItem {
  id?: string | number | null;
  productId?: string | number | null;
  productName?: string | null;
  imageUrl?: string | null;
  quantity?: number | string | null;
}

interface ApiOrderSummary {
  id: string;
  orderNumber: string;
  status: DemoOrder["status"];
  paymentStatus: DemoOrder["paymentStatus"];
  subtotal?: number | string | null;
  shippingAmount?: number | string | null;
  discountAmount?: number | string | null;
  totalAmount?: number | string | null;
  currency?: DemoOrder["currency"];
  customerName?: string | null;
  customerPhone?: string | null;
  createdAt: string | Date;
  itemCount?: number | string | null;
  items?: ApiOrderPreviewItem[];
}

export default function AccountPageClient() {
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();
  const [orders, setOrders] = useState<DemoOrder[]>([]);
  const [reviewCount, setReviewCount] = useState<number>(0);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const signOutTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  useEffect(() => {
    async function loadAccountData() {
      if (!user) return;
      const ordersPromise = (async () => {
        try {
          const res = await fetch("/api/orders");
          if (res.ok) {
            const data = await res.json();
            if (data.ok && Array.isArray(data.orders)) {
              const mapped: DemoOrder[] = (data.orders as ApiOrderSummary[]).map((o) => ({
                id: o.id,
                orderNumber: o.orderNumber,
                status: o.status,
                paymentStatus: o.paymentStatus,
                paymentMethod: o.paymentStatus === "paid" ? "Razorpay (Paid)" : "Razorpay (Pending)",
                subtotal: Number(o.subtotal || 0),
                shippingAmount: Number(o.shippingAmount || 0),
                discountAmount: Number(o.discountAmount || 0),
                totalAmount: Number(o.totalAmount || 0),
                currency: o.currency || "INR",
                shippingFullName: o.customerName || user.fullName || "Customer",
                shippingPhone: o.customerPhone || user.phone || "",
                shippingEmail: user.email,
                shippingAddressLine1: "",
                shippingCity: "",
                shippingState: "",
                shippingPostalCode: "",
                shippingCountry: "India",
                createdAt: typeof o.createdAt === "string" ? o.createdAt : new Date(o.createdAt).toISOString(),
                itemCount: Number(o.itemCount ?? 0),
                items: Array.isArray(o.items)
                  ? o.items.map((it) => ({
                      id: String(it.id || ""),
                      productId: String(it.productId || ""),
                      productName: String(it.productName || "Product"),
                      slug: "",
                      image: normalizeImageUrl(it.imageUrl) || "/product-samples/1.jpeg",
                      unitPrice: 0,
                      quantity: Number(it.quantity || 1),
                      discountAmount: 0,
                      lineTotal: 0,
                    }))
                  : [],
              }));
              setOrders(mapped);
              return;
            }
          }
        } catch {
          // network failure
        }
        setOrders([]);
      })();

      const reviewsPromise = (async () => {
        try {
          const res = await fetch("/api/account/reviews", {
            cache: "no-store",
            credentials: "same-origin",
          });
          if (res.ok) {
            const data = await res.json();
            if (data.ok && Array.isArray(data.reviews)) {
              setReviewCount(data.reviews.length);
              return;
            }
          }
        } catch {
          // keep default 0
        }
        setReviewCount(0);
      })();

      await Promise.all([ordersPromise, reviewsPromise]);
    }

    if (user) {
      loadAccountData().finally(() => setOrdersLoading(false));
    }
  }, [user]);

  const handleSignOut = () => {
    setShowSignOutConfirm(true);
  };

  const closeSignOutConfirm = () => {
    if (isSigningOut) return;
    setShowSignOutConfirm(false);
    requestAnimationFrame(() => signOutTriggerRef.current?.focus());
  };

  useEffect(() => {
    if (!showSignOutConfirm) return;
    cancelBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSigningOut) {
        setShowSignOutConfirm(false);
        requestAnimationFrame(() => signOutTriggerRef.current?.focus());
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showSignOutConfirm, isSigningOut]);

  const confirmSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await logout();
    } catch {
      // Silent catch
    } finally {
      setIsSigningOut(false);
      setShowSignOutConfirm(false);
    }
    router.push("/login");
  };

  if (isLoading || !user || ordersLoading) {
    return (
      <AccountShell>
        <div className="flex gap-8 lg:gap-12 animate-pulse" aria-busy="true">
          <div className="hidden md:block w-56 lg:w-60 shrink-0 h-64 bg-neutral-200/60 rounded-2xl" />
          <div className="flex-1 space-y-6">
            <div className="h-36 bg-neutral-200/60 rounded-2xl" />
            <div className="h-48 bg-neutral-200/60 rounded-2xl" />
          </div>
        </div>
      </AccountShell>
    );
  }

  return (
    <AccountShell>
      {/* Logout confirmation bottom sheet (mobile) / centered modal (desktop) */}
      {showSignOutConfirm &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-end md:items-center justify-center md:p-4 bg-neutral-900/50 backdrop-blur-[2px]"
            onClick={closeSignOutConfirm}
          >
            <div
              className="w-full md:max-w-sm bg-surface rounded-t-[28px] md:rounded-[24px] shadow-[0_12px_40px_rgba(32,33,36,0.18)] border-t md:border border-neutral-200/80 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:p-7 animate-in slide-in-from-bottom-3 md:zoom-in-95 duration-200"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="signout-title"
              aria-describedby="signout-desc"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Mobile bottom-sheet grab handle */}
              <div
                className="md:hidden mx-auto mb-4 h-1 w-10 rounded-full bg-neutral-300"
                aria-hidden="true"
              />

              <h3
                id="signout-title"
                className="text-center font-display text-2xl font-bold text-error mb-3.5"
              >
                Logout
              </h3>

              <div className="border-t border-neutral-200/90 pt-4 pb-6 text-center">
                <p className="text-base font-semibold text-neutral-900">
                  Are you sure you want to log out?
                </p>
                <p
                  id="signout-desc"
                  className="text-xs text-neutral-500 mt-1.5"
                >
                  You&apos;ll need to sign in again to access your orders and wishlist.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  ref={cancelBtnRef}
                  type="button"
                  disabled={isSigningOut}
                  onClick={closeSignOutConfirm}
                  className="flex-1 h-12 rounded-full bg-neutral-100 hover:bg-neutral-200/80 text-neutral-900 text-sm font-semibold transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSigningOut}
                  onClick={confirmSignOut}
                  className="flex-1 h-12 rounded-full bg-error hover:bg-[#a60606] text-white text-sm font-semibold transition-all active:scale-95 shadow-[0_4px_14px_rgba(192,7,7,0.20)] focus-visible:outline-2 focus-visible:outline-neutral-900 disabled:opacity-60 cursor-pointer"
                >
                  {isSigningOut ? "Logging out..." : "Yes, Logout"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      <div className="space-y-6">
        <AccountOverview orders={orders} reviewCount={reviewCount} />
        <OrderHistory orders={orders} compact />
        <button
          ref={signOutTriggerRef}
          type="button"
          onClick={handleSignOut}
          className="min-h-12 w-full rounded-full border border-neutral-300 bg-surface px-5 text-sm font-semibold text-error hover:bg-red-50 transition-colors cursor-pointer"
        >
          Log out
        </button>
      </div>
    </AccountShell>
  );
}
