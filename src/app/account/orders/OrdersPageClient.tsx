"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AccountShell,
  AccountNavigation,
  OrderHistory,
} from "@/components/customer/account";
import { useAuth } from "@/context/AuthContext";
import { normalizeImageUrl } from "@/lib/product-image";
import type { DemoOrder } from "@/lib/order-model";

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

type OrderFilterKey = "all" | "placed" | "shipped" | "delivered";

const ORDER_FILTERS: Array<{ key: OrderFilterKey; label: string }> = [
  { key: "all", label: "All" },
  { key: "placed", label: "Placed" },
  { key: "shipped", label: "In Transit" },
  { key: "delivered", label: "Delivered" },
];

function parseFilterParam(raw: string | null): OrderFilterKey {
  if (raw === "placed" || raw === "confirmed" || raw === "processing" || raw === "pending") {
    return "placed";
  }
  if (raw === "shipped" || raw === "in-transit") return "shipped";
  if (raw === "delivered") return "delivered";
  return "all";
}

export default function OrdersPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading, logout } = useAuth();
  const [orders, setOrders] = useState<DemoOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  const activeFilter = parseFilterParam(searchParams.get("status"));

  useEffect(() => {
    async function loadOrders() {
      if (user) {
        try {
          const res = await fetch("/api/orders", { cache: "no-store" });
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
                shippingPhone: o.customerPhone || user.phone || "+91 98765 43210",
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
        } catch {}
        setOrders([]);
      }
    }

    if (user) {
      loadOrders().finally(() => setOrdersLoading(false));
    }
  }, [user]);

  const filteredOrders = useMemo(() => {
    switch (activeFilter) {
      case "placed":
        return orders.filter(
          (o) => o.status === "pending" || o.status === "confirmed" || o.status === "processing"
        );
      case "shipped":
        return orders.filter((o) => o.status === "shipped");
      case "delivered":
        return orders.filter((o) => o.status === "delivered");
      default:
        return orders;
    }
  }, [orders, activeFilter]);

  const filterCounts = useMemo(
    () => ({
      all: orders.length,
      placed: orders.filter(
        (o) => o.status === "pending" || o.status === "confirmed" || o.status === "processing"
      ).length,
      shipped: orders.filter((o) => o.status === "shipped").length,
      delivered: orders.filter((o) => o.status === "delivered").length,
    }),
    [orders]
  );

  const handleSelectFilter = (key: OrderFilterKey) => {
    if (key === "all") {
      router.replace("/account/orders", { scroll: false });
    } else {
      router.replace(`/account/orders?status=${key}`, { scroll: false });
    }
  };

  React.useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [user, isLoading, router]);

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

  if (isLoading || ordersLoading) {
    return (
      <AccountShell>
        <div className="flex gap-8 lg:gap-12 animate-pulse" aria-busy="true">
          <div className="hidden md:block w-56 lg:w-60 shrink-0 h-64 bg-neutral-200/60 rounded-2xl" />
          <div className="flex-1 space-y-6">
            <div className="h-48 bg-neutral-200/60 rounded-2xl" />
          </div>
        </div>
      </AccountShell>
    );
  }

  if (!user) {
    return null;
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

      <div className="flex gap-8 lg:gap-12">
        <div className="hidden md:block w-56 lg:w-60 shrink-0">
          <AccountNavigation onSignOut={handleSignOut} />
        </div>

        <div className="flex-1 min-w-0 space-y-4">
          {/* Mobile Navigation */}
          <div className="md:hidden">
            <AccountNavigation onSignOut={handleSignOut} />
          </div>

          {orders.length > 0 && (
            <div
              role="tablist"
              aria-label="Filter orders by status"
              className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide"
            >
              {ORDER_FILTERS.map((tab) => {
                const active = activeFilter === tab.key;
                const count = filterCounts[tab.key];
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectFilter(tab.key)}
                    style={active ? { color: "#FFFFFF" } : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                      active
                        ? "bg-neutral-900 border-neutral-900 text-white"
                        : "bg-surface border-neutral-200 text-neutral-700 hover:bg-neutral-100"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-full ${
                        active ? "bg-white/20 text-white" : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {orders.length > 0 && filteredOrders.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 bg-surface p-8 text-center space-y-3 shadow-card">
              <p className="text-sm font-bold text-neutral-900">
                No {ORDER_FILTERS.find((f) => f.key === activeFilter)?.label.toLowerCase()} orders yet
              </p>
              <button
                type="button"
                onClick={() => handleSelectFilter("all")}
                className="btn-base btn-secondary h-10 px-5 text-xs"
              >
                Show All Orders
              </button>
            </div>
          ) : (
            <OrderHistory orders={filteredOrders} />
          )}
        </div>
      </div>
    </AccountShell>
  );
}
