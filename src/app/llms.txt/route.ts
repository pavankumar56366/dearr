import { NextRequest, NextResponse } from "next/server";
import { getAgentCatalogSnapshot } from "@/lib/server/agent-catalog";
import { resolveRequestOrigin } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = resolveRequestOrigin(request.headers, request.nextUrl.origin);
  const { settings, categories, products } = await getAgentCatalogSnapshot(40);

  const lines: string[] = [
    `# ${settings.storeName} — 3D Printed Products`,
    "",
    `> ${settings.tagline} Precision 3D printed spiritual idols, articulated toys, custom keychains, desk organizers, night lamps, and collectibles made with eco-friendly PLA+ and delivered pan-India.`,
    "",
    "## Store & Contact Information",
    `- Website: ${origin}/`,
    `- Storefront Address: ${settings.businessAddress}, ${settings.city}, ${settings.state} ${settings.postalCode}, India`,
    `- Email: ${settings.supportEmail}`,
    `- Phone: ${settings.supportPhone}`,
    `- Currency: INR (₹)`,
    `- Free Prepaid Shipping: Orders >= ₹${settings.freeShippingThreshold.toLocaleString("en-IN")}`,
    `- Cash on Delivery (COD): ${settings.codEnabled ? `Available (up to ₹${settings.codMaxOrderValue.toLocaleString("en-IN")})` : "Prepaid only"}`,
    `- Instagram: https://www.instagram.com/dearr.in_`,
    "",
    "## Key Pages",
    `- [Home](${origin}/): Storefront overview, offers, and featured 3D printed collections`,
    `- [Shop Catalog](${origin}/shop): Full searchable and filterable product catalog with live INR pricing`,
    `- [About Us](${origin}/about): Brand story, PLA+ material standards, and studio details`,
    `- [How It Works](${origin}/how-it-works): 4-step additive 3D printing, inspection, and shipping workflow`,
    `- [Contact Us](${origin}/contact): Support form, direct email, phone, and studio location`,
    `- [Privacy Policy](${origin}/privacy): Customer privacy, order data, and payment security policy`,
    `- [Terms of Service](${origin}/terms): Ordering, COD rules, shipping, and replacement terms`,
    "",
    "## Categories",
    ...categories.map(
      (cat) =>
        `- [${cat.name}](${origin}/shop?category=${encodeURIComponent(cat.slug)}): ${cat.description || `${cat.name} collection`}`
    ),
    "",
    "## Featured & Popular Products (INR)",
    ...products.slice(0, 20).map(
      (p) =>
        `- [${p.name}](${origin}/product/${encodeURIComponent(p.slug)}): ₹${p.price.toLocaleString("en-IN")} (${p.inStock ? "In stock" : "Made to order / Out of stock"}) — ${p.categoryName}`
    ),
    "",
    "## Agent & Machine-Readable Endpoints",
    `- [robots.txt](${origin}/robots.txt): Crawl rules, Content-Signal policy, and Sitemap pointer`,
    `- [sitemap.xml](${origin}/sitemap.xml): Full XML sitemap of storefront pages, categories, and products`,
    `- [MCP Server Card](${origin}/.well-known/mcp/server-card.json): SEP-1649 discovery document for Dearr's read-only catalog MCP server`,
    `- [MCP Endpoint](${origin}/api/mcp): Streamable HTTP JSON-RPC 2.0 endpoint for read-only catalog search and pincode checks`,
    `- Content Negotiation: Send \`Accept: text/markdown\` on public storefront URLs to receive token-efficient Markdown responses`,
    "",
  ];

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  });
}
