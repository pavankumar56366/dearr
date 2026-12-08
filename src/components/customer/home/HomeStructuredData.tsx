import { headers } from "next/headers";
import { getAgentCatalogSnapshot } from "@/lib/server/agent-catalog";
import { resolveRequestOrigin } from "@/lib/site";

export default async function HomeStructuredData() {
  const reqHeaders = await headers();
  const origin = resolveRequestOrigin(reqHeaders);
  const { settings, products } = await getAgentCatalogSnapshot(12);

  const featuredProducts = products.slice(0, 8);
  const organizationId = `${origin}/#organization`;
  const localBusinessId = `${origin}/#localbusiness`;
  const websiteId = `${origin}/#website`;

  const address = {
    "@type": "PostalAddress",
    streetAddress: settings.businessAddress,
    addressLocality: settings.city,
    addressRegion: settings.state,
    postalCode: settings.postalCode,
    addressCountry: "IN",
  };

  const contactPoint = {
    "@type": "ContactPoint",
    contactType: "customer service",
    email: settings.supportEmail,
    telephone: settings.supportPhone,
    areaServed: "IN",
    availableLanguage: ["English", "Hindi"],
  };

  const sameAs = ["https://www.instagram.com/dearr.in_"];

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": organizationId,
        name: settings.storeName,
        url: `${origin}/`,
        logo: {
          "@type": "ImageObject",
          url: `${origin}/brand/dearr-logo.png`,
        },
        description:
          "Indian 3D printing studio crafting spiritual idols, articulated toys, custom keychains, desk organizers, and lithophane lamps using eco-friendly PLA+.",
        email: settings.supportEmail,
        telephone: settings.supportPhone,
        address,
        contactPoint,
        sameAs,
      },
      {
        "@type": "LocalBusiness",
        "@id": localBusinessId,
        name: `${settings.storeName} — 3D Printed Products`,
        url: `${origin}/`,
        image: `${origin}/brand/dearr-logo.png`,
        priceRange: "₹₹",
        email: settings.supportEmail,
        telephone: settings.supportPhone,
        address,
        contactPoint,
        areaServed: "IN",
        sameAs,
        parentOrganization: { "@id": organizationId },
      },
      {
        "@type": "WebSite",
        "@id": websiteId,
        name: settings.storeName,
        url: `${origin}/`,
        publisher: { "@id": organizationId },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${origin}/shop?search={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "WebPage",
        "@id": `${origin}/#webpage`,
        url: `${origin}/`,
        name: "Dearr — 3D Printed Products | Love Collects. We Deliver.",
        description:
          "Precision 3D printed products — spiritual idols, articulated toys, custom keychains, desk organizers, lithophane lamps and more. Delivered across India.",
        isPartOf: { "@id": websiteId },
        about: { "@id": organizationId },
        inLanguage: "en-IN",
      },
      {
        "@type": "ItemList",
        "@id": `${origin}/#featured-products`,
        name: "Featured 3D Printed Products",
        numberOfItems: featuredProducts.length,
        itemListElement: featuredProducts.map((product, index) => ({
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Product",
            name: product.name,
            description: product.description,
            url: `${origin}/product/${encodeURIComponent(product.slug)}`,
            ...(product.imageUrl
              ? {
                  image: product.imageUrl.startsWith("http")
                    ? product.imageUrl
                    : `${origin}${product.imageUrl.startsWith("/") ? "" : "/"}${product.imageUrl}`,
                }
              : {}),
            brand: { "@id": organizationId },
            category: product.categoryName,
            offers: {
              "@type": "Offer",
              url: `${origin}/product/${encodeURIComponent(product.slug)}`,
              priceCurrency: "INR",
              price: product.price,
              availability: product.inStock
                ? "https://schema.org/InStock"
                : "https://schema.org/OutOfStock",
              seller: { "@id": organizationId },
            },
          },
        })),
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
      }}
    />
  );
}
