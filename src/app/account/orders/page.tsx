import type { Metadata } from "next";
import { Suspense } from "react";
import OrdersPageClient from "./OrdersPageClient";

export const metadata: Metadata = {
  title: "My Orders — Dearr | 3D Printed Products",
  description: "View your Dearr order history and track your 3D printed products.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function OrdersPage() {
  return (
    <Suspense fallback={null}>
      <OrdersPageClient />
    </Suspense>
  );
}
