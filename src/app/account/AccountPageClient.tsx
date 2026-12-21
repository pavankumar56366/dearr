"use client";

import React, { useState, useEffect } from "react";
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

  const confirmSignOut = async () => {
    try {
      await logout();
    } catch {
      // Silent catch
    }
    setShowSignOutConfirm(false);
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
      {/* Sign-out confirmation overlay */}
      {showSignOutConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-sm">
          <div
            className="bg-surface rounded-2xl shadow-modal border border-neutral-200 p-6 w-full max-w-sm"
            role="alertdialog"
            aria-labelledby="signout-title"
            aria-describedby="signout-desc"
          >
            <h3
              id="signout-title"
              className="text-lg font-bold text-neutral-900 mb-1"
            >
              Sign Out?
            </h3>
            <p
              id="signout-desc"
              className="text-sm text-neutral-500 mb-5"
            >
              You&apos;ll need to log in again to access your account and order history.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={confirmSignOut}
                className="flex-1 h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-all active:scale-95"
              >
                Sign Out
              </button>
              <button
                type="button"
                onClick={() => setShowSignOutConfirm(false)}
                className="flex-1 h-11 rounded-xl border border-neutral-300 text-neutral-700 hover:bg-neutral-50 text-sm font-medium transition-all active:scale-95"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-6">
        <AccountOverview orders={orders} reviewCount={reviewCount} />
        <OrderHistory orders={orders} compact />
        <button type="button" onClick={handleSignOut}
          className="min-h-11 w-full rounded-xl border border-neutral-300 bg-surface px-5 text-sm font-semibold text-red-700 hover:bg-red-50">
          Sign Out
        </button>
      </div>
    </AccountShell>
  );
}
