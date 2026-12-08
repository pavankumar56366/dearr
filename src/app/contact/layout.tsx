import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact Us — Dearr | 3D Printed Products",
  description:
    "Get in touch with Dearr for custom 3D printed orders, bulk gifting, order tracking support, or general inquiries.",
  alternates: {
    canonical: "/contact",
  },
};

export default function ContactLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
