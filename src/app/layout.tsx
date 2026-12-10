import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import { StorefrontShell } from "@/components/customer";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";
import { WishlistProvider } from "@/context/WishlistContext";
import { getWebMcpBootstrapScript } from "@/lib/mcp-tools";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

import {
  BRAND_OG_FALLBACK_HEIGHT,
  BRAND_OG_FALLBACK_PATH,
  BRAND_OG_FALLBACK_WIDTH,
  DEFAULT_SITE_URL,
  getSiteUrl,
  toProductionHttpsAssetUrl,
} from "@/lib/site";

const defaultOgImageUrl = toProductionHttpsAssetUrl(BRAND_OG_FALLBACK_PATH);

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: "Dearr — 3D Printed Products | Love Collects. We Deliver.",
  description: "Precision 3D printed products — spiritual idols, articulated toys, custom keychains, desk organizers, lithophane lamps and more. Delivered across India.",
  icons: {
    icon: "/favicon.ico",
  },
  openGraph: {
    title: "Dearr — 3D Printed Products | Love Collects. We Deliver.",
    description: "Precision 3D printed products — spiritual idols, articulated toys, custom keychains, desk organizers, lithophane lamps and more. Delivered across India.",
    url: DEFAULT_SITE_URL,
    siteName: "Dearr",
    type: "website",
    images: [
      {
        url: defaultOgImageUrl,
        width: BRAND_OG_FALLBACK_WIDTH,
        height: BRAND_OG_FALLBACK_HEIGHT,
        alt: "Dearr — 3D Printed Gifts & Collectibles",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Dearr — 3D Printed Products | Love Collects. We Deliver.",
    description: "Precision 3D printed products — spiritual idols, articulated toys, custom keychains, desk organizers, lithophane lamps and more. Delivered across India.",
    images: [defaultOgImageUrl],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#FFFDF8",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-canvas text-neutral-700 font-sans antialiased flex flex-col">
        <AuthProvider>
          <CartProvider>
            <WishlistProvider>
              <StorefrontShell>{children}</StorefrontShell>
            </WishlistProvider>
          </CartProvider>
        </AuthProvider>
        <Script
          id="dearr-webmcp-bootstrap"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: getWebMcpBootstrapScript() }}
        />
      </body>
    </html>
  );
}
