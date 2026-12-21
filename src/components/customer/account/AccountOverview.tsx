"use client";

import React from "react";
import Link from "next/link";
import {
  PackageIcon,
  TruckIcon,
  CheckIcon,
  MapPinIcon,
  UserIcon,
  StarOutlineIcon,
} from "@/components/customer/Icons";
import type { DemoOrder } from "@/lib/order-model";

interface AccountOverviewProps {
  orders: DemoOrder[];
  reviewCount?: number;
}

export default function AccountOverview({ orders, reviewCount = 0 }: AccountOverviewProps) {
  const stats = {
    total: orders.length,
    shipped: orders.filter((o) => o.status === "shipped").length,
    delivered: orders.filter((o) => o.status === "delivered").length,
  };

  return (
    <section aria-label="Account overview">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard
          icon={<PackageIcon size={18} />}
          label="Total Orders"
          value={stats.total}
          href="/account/orders"
          color="bg-neutral-100 text-neutral-600"
        />
        <StatCard
          icon={<TruckIcon size={18} />}
          label="In Transit"
          value={stats.shipped}
          href="/account/orders?status=shipped"
          color="bg-blue-50 text-blue-700"
        />
        <StatCard
          icon={<CheckIcon size={18} className="stroke-[3]" />}
          label="Delivered"
          value={stats.delivered}
          href="/account/orders?status=delivered"
          color="bg-emerald-50 text-emerald-700"
        />
        <StatCard
          icon={<StarOutlineIcon size={18} />}
          label="My Reviews"
          value={reviewCount}
          href="/account/reviews"
          color="bg-amber-50 text-amber-700"
        />
        <StatCard
          icon={<MapPinIcon size={18} />}
          label="Addresses"
          href="/account/addresses"
          color="bg-neutral-100 text-neutral-600"
        />
        <StatCard
          icon={<UserIcon size={18} />}
          label="Profile"
          href="/account/profile"
          color="bg-neutral-100 text-neutral-600"
        />
      </div>
    </section>
  );
}

function StatCard({
  icon,
  label,
  value,
  href,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value?: number;
  href: string;
  color: string;
}) {
  return (
    <Link
      href={href}
      className="interactive-card group flex flex-col items-center sm:items-start gap-2 p-4 rounded-2xl border border-neutral-200 bg-surface hover:shadow-card transition-all"
    >
      <div
        className={`w-9 h-9 rounded-lg flex items-center justify-center ${color}`}
      >
        {icon}
      </div>
      <div className="text-center sm:text-left">
        {value !== undefined && <p className="text-xl sm:text-2xl font-bold text-neutral-900">{value}</p>}
        <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
          {label}
        </p>
      </div>
    </Link>
  );
}
