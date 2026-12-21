import { NextRequest, NextResponse } from "next/server";
import {
  getAgentCatalogSnapshot,
  getAgentProductBySlug,
  getSafeStoreSettings,
} from "@/lib/server/agent-catalog";
import { getSiteUrl } from "@/lib/site";
import { safeDecodePathParam } from "@/lib/server/security-log";

export const dynamic = "force-dynamic";

function markdownResponse(markdown: string, status = 200) {
  return new NextResponse(markdown, {
    status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      Vary: "Accept",
      "Cache-Control": "public, max-age=120, s-maxage=120",
    },
  });
}

export async function GET(request: NextRequest) {
  const origin = getSiteUrl();
  const rawPath = (request.nextUrl.searchParams.get("path") || "/").trim().slice(0, 200);
  const path = rawPath === "" ? "/" : rawPath.startsWith("/") ? rawPath : `/${rawPath}`;

  if (path === "/" || path === "/index") {
    const { settings, categories, products } = await getAgentCatalogSnapshot(16);
    const lines = [
      `# ${settings.storeName} — 3D Printed Products`,
      "",
      `> ${settings.tagline}`,
      "",
      "Dearr is an Indian 3D printing studio crafting spiritual idols, articulated toys, custom keychains, desk organizers, lithophane lamps, and collectibles made from eco-friendly PLA+.",
      "",
      "## Quick Facts",
      `- Canonical URL: ${origin}/`,
      `- Currency: INR (₹)`,
      `- Free Prepaid Shipping: Above ₹${settings.freeShippingThreshold.toLocaleString("en-IN")}`,
      `- Cash on Delivery: ${settings.codEnabled ? `Available up to ₹${settings.codMaxOrderValue.toLocaleString("en-IN")}` : "Prepaid only"}`,
      `- Support Email: ${settings.supportEmail}`,
      `- Support Phone: ${settings.supportPhone}`,
      `- Studio Address: ${settings.businessAddress}, ${settings.city}, ${settings.state} ${settings.postalCode}, India`,
      "",
      "## Key Storefront Pages",
      `- [Shop Catalog](${origin}/shop)`,
      `- [About Us](${origin}/about)`,
      `- [How It Works](${origin}/how-it-works)`,
      `- [Contact Us](${origin}/contact)`,
      `- [Privacy Policy](${origin}/privacy)`,
      `- [Terms of Service](${origin}/terms)`,
      "",
      "## Categories",
      ...categories.map(
        (c) => `- [${c.name}](${origin}/shop?category=${encodeURIComponent(c.slug)}): ${c.description}`
      ),
      "",
      "## Featured Products",
      ...products.slice(0, 12).map(
        (p) =>
          `- [${p.name}](${origin}/product/${encodeURIComponent(p.slug)}) — ₹${p.price.toLocaleString("en-IN")} (${p.inStock ? "In stock" : "Made to order"})`
      ),
      "",
    ];
    return markdownResponse(lines.join("\n"));
  }

  if (path === "/shop") {
    const search = (request.nextUrl.searchParams.get("search") || "").trim().slice(0, 120).toLowerCase();
    const category = (request.nextUrl.searchParams.get("category") || "").trim().slice(0, 80).toLowerCase();
    const { categories, products } = await getAgentCatalogSnapshot(100);
    const filtered = products.filter((p) => {
      const matchQuery =
        !search ||
        p.name.toLowerCase().includes(search) ||
        p.description.toLowerCase().includes(search);
      const matchCategory = !category || p.categorySlug.toLowerCase() === category;
      return matchQuery && matchCategory;
    });

    const lines = [
      "# Shop 3D Printed Products — Dearr",
      "",
      `Canonical URL: ${origin}/shop`,
      `Showing ${filtered.length} product(s)${category ? ` in category \`${category}\`` : ""}${search ? ` matching "${search}"` : ""}.`,
      "",
      "## Categories",
      ...categories.map((c) => `- [${c.name}](${origin}/shop?category=${encodeURIComponent(c.slug)})`),
      "",
      "## Products",
      ...filtered.slice(0, 50).map(
        (p) =>
          `### [${p.name}](${origin}/product/${encodeURIComponent(p.slug)})\n- Price: ₹${p.price.toLocaleString("en-IN")} INR\n- Category: ${p.categoryName}\n- Availability: ${p.inStock ? "In Stock" : "Out of Stock"}\n- Summary: ${p.description}`
      ),
      "",
    ];
    return markdownResponse(lines.join("\n"));
  }

  if (path.startsWith("/product/")) {
    const rawSlug = path.replace(/^\/product\//, "").split("/")[0] || "";
    const slug = (safeDecodePathParam(rawSlug) || "").trim().slice(0, 120);
    const product = slug ? await getAgentProductBySlug(slug) : null;
    if (!product) {
      return markdownResponse(`# Product Not Found\n\nNo active product matched \`${slug}\`. Browse the [Dearr Shop](${origin}/shop).`, 404);
    }
    const lines = [
      `# ${product.name}`,
      "",
      `- Canonical URL: ${origin}/product/${encodeURIComponent(product.slug)}`,
      `- Category: ${product.categoryName}`,
      `- Price: ₹${product.price.toLocaleString("en-IN")} INR`,
      ...(product.compareAtPrice ? [`- Compare at Price: ₹${product.compareAtPrice.toLocaleString("en-IN")} INR`] : []),
      `- Availability: ${product.inStock ? "In Stock" : "Out of Stock"}`,
      "",
      "## Description",
      product.description,
      "",
    ];
    return markdownResponse(lines.join("\n"));
  }

  if (path === "/about") {
    const settings = await getSafeStoreSettings();
    return markdownResponse(
      [
        `# About ${settings.storeName}`,
        "",
        `> ${settings.tagline}`,
        "",
        `Dearr is an Indian 3D printing studio based in ${settings.city}, ${settings.state}, crafting spiritual idols, articulated toys, custom keychains, desk organizers, and lithophane lamps using plant-derived PLA+ at 0.12mm–0.20mm print precision.`,
        "",
        "## Contact",
        `- Email: ${settings.supportEmail}`,
        `- Phone: ${settings.supportPhone}`,
        `- Address: ${settings.businessAddress}, ${settings.city}, ${settings.state} ${settings.postalCode}, India`,
        "",
      ].join("\n")
    );
  }

  if (path === "/how-it-works") {
    return markdownResponse(
      [
        "# How Dearr Crafts Precision 3D Printed Products",
        "",
        "1. **Design & Digital Modeling**: Custom 3D models engineered for crisp detail and smooth articulation.",
        "2. **Precision 3D Printing**: Printed layer-by-layer at 0.12mm–0.20mm using non-toxic, eco-friendly PLA+.",
        "3. **Manual Quality Inspection**: Every piece is hand-checked for joint movement, clean seams, and finish.",
        "4. **Careful Packaging & Fast Shipping**: Cushioned protective packaging dispatched pan-India with live tracking.",
        "",
      ].join("\n")
    );
  }

  if (path === "/contact") {
    const settings = await getSafeStoreSettings();
    return markdownResponse(
      [
        `# Contact ${settings.storeName}`,
        "",
        `- Email: [${settings.supportEmail}](mailto:${settings.supportEmail})`,
        `- Phone: [${settings.supportPhone}](tel:${settings.supportPhone.replace(/[^+\d]/g, "")})`,
        `- Studio: ${settings.businessAddress}, ${settings.city}, ${settings.state} ${settings.postalCode}, India`,
        `- Web Form: ${origin}/contact`,
        "",
      ].join("\n")
    );
  }

  if (path === "/privacy") {
    const settings = await getSafeStoreSettings();
    return markdownResponse(
      [
        "# Privacy Policy — Dearr",
        "",
        "Dearr collects contact, shipping, and order details strictly to manufacture and deliver orders. Online payments are processed via Razorpay; Dearr does not store raw payment card or UPI credentials.",
        "",
        `Questions or data requests: ${settings.supportEmail} (${settings.supportPhone})`,
        "",
      ].join("\n")
    );
  }

  if (path === "/terms") {
    const settings = await getSafeStoreSettings();
    return markdownResponse(
      [
        "# Terms of Service — Dearr",
        "",
        `Prices are listed in INR. Prepaid orders qualify for free shipping above ₹${settings.freeShippingThreshold.toLocaleString("en-IN")}. Cash on Delivery is available up to ₹${settings.codMaxOrderValue.toLocaleString("en-IN")} on serviceable Indian PIN codes.`,
        "",
        `Support: ${settings.supportEmail} | ${settings.supportPhone}`,
        "",
      ].join("\n")
    );
  }

  return markdownResponse(`# Page Not Found\n\nSee [Dearr Storefront](${origin}/) or [llms.txt](${origin}/llms.txt).`, 404);
}
