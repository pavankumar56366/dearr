import Image from "next/image";
import Link from "next/link";
import { Footer, ProductCard, ProductGrid } from "@/components/customer/home";
import {
  CollectionHero,
  CollectionOffer,
  HomeSearch,
  type HomeOffer,
} from "@/components/customer/home/HomeDiscovery";
import { getProductPrimaryImage, isUploadPath } from "@/lib/product-image";
import {
  listCategories,
  listProducts,
  getActiveDiscounts,
  type Discount,
  type Product,
  type Category,
} from "@/lib/server";

export const dynamic = "force-dynamic";

const categoryPhotos: Record<string, string> = {
  devotional: "ganesh-idol-white-classic.jpg",
  keychain: "custom-name-keychain.png",
  "night-lamp": "photo-moon-lamp.jpeg",
  curio: "cat-figurine-cream-cartoon.jpg",
  "lithophane-panel": "family-photo-lithophane-panel.jpg",
  customized: "personalized-name-plate.jpeg",
};

function selectOffer(
  discounts: Discount[],
  categories: Category[],
  products: Product[],
): HomeOffer | null {
  for (const discount of discounts) {
    const category = categories.find((item) =>
      discount.categoryIds?.includes(item.id),
    );
    const product = products.find((item) =>
      discount.productIds?.includes(item.id),
    );
    let caption = "Store offer";
    let href = "/shop";
    if (discount.scope === "category") {
      if (!category) continue;
      href = "/shop?cat=" + encodeURIComponent(category.slug);
      caption = category.name;
    }
    if (discount.scope === "product") {
      if (!product) continue;
      href = "/product/" + product.slug;
      caption = product.name;
    }
    const amount =
      discount.discountType === "percentage"
        ? discount.value + "%"
        : "₹" + discount.value;
    return {
      caption,
      href,
      title: amount + " off",
      ends: discount.endAt?.getTime() ?? null,
    };
  }
  return null;
}

export default async function HomePage() {
  const [cats, featured, newest, promotions] = await Promise.allSettled([
    listCategories({ isActive: true }),
    listProducts({ isActive: true, isFeatured: true, pageSize: 8 }),
    listProducts({ isActive: true, sort: "newest", pageSize: 8 }),
    getActiveDiscounts(),
  ]);
  const categories = cats.status === "fulfilled" ? cats.value : [];
  const picks = featured.status === "fulfilled" ? featured.value.products : [];
  const arrivals = newest.status === "fulfilled" ? newest.value.products : [];
  const products = [...picks, ...arrivals];
  const rail = picks.length ? picks : arrivals;
  const slides = rail.slice(0, 4).map((p) => ({
    title: p.name,
    caption: p.category?.name || "3D-printed gifts",
    href: "/product/" + p.slug,
    image: getProductPrimaryImage(p),
  }));
  const tiles = [
    ...new Set([
      ...Object.keys(categoryPhotos).map((slug) =>
        categories.find((cat) => cat.slug === slug),
      ),
      ...categories,
    ]),
  ].filter((cat): cat is Category => Boolean(cat));
  const custom = categories.find((cat) => cat.slug === "customized");
  const fallback = {
    title: custom ? "Personalized gifts" : "Shop the collection",
    caption: "3D-printed by Dearr",
    href: custom ? "/shop?cat=customized" : "/shop",
    ends: null,
  };
  const offer = selectOffer(
    promotions.status === "fulfilled" ? promotions.value : [],
    categories,
    products,
  );
  const failed = [cats, featured, newest].find(
    (result) => result.status === "rejected",
  );
  if (failed?.status === "rejected")
    console.error("[Home Page Data Fetch Error]", failed.reason);

  return (
    <main id="home-page">
      <div className="mx-auto max-w-6xl space-y-4 px-3 py-3 sm:space-y-6 sm:px-6">
        <h1 className="sr-only">Dearr 3D-printed gifts</h1>
        <HomeSearch
          categories={categories.map(({ name, slug }) => ({ name, slug }))}
        />
        <CollectionHero slides={slides} />
        {failed && (
          <p role="status" className="text-sm">
            Some collections could not load. Please refresh to try again.
          </p>
        )}
        {tiles.length > 0 && (
          <section aria-label="Shop by Category">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-bold">Shop by Category</h2>
              <Link className="text-xs underline" href="/shop">
                View all →
              </Link>
            </div>
            <div className="grid auto-cols-[calc((100%_-_2rem)/5)] grid-flow-col gap-2 overflow-x-auto pb-1 sm:auto-cols-[6.5rem]">
              {tiles.map((cat) => {
                const photo = categoryPhotos[cat.slug];
                const image = photo
                  ? "/uploads/products/" + photo
                  : getProductPrimaryImage(
                      products.find((p) => p.categoryId === cat.id),
                      "",
                    );
                return (
                  <Link
                    key={cat.id}
                    href={"/shop?cat=" + encodeURIComponent(cat.slug)}
                    className="min-w-0 text-center"
                  >
                    <span className="relative grid aspect-[4/5] place-items-center overflow-hidden rounded-lg bg-[#e8eddf]">
                      {image ? (
                        <Image
                          src={image}
                          alt=""
                          fill
                          sizes="100px"
                          unoptimized={isUploadPath(image)}
                          className="object-cover"
                        />
                      ) : (
                        <span aria-hidden="true">{cat.name.slice(0, 1)}</span>
                      )}
                    </span>
                    <span className="mt-1 block break-words text-xs font-medium">
                      {cat.name}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
        <CollectionOffer offer={offer} fallback={fallback} />
        {rail.length > 0 && (
          <section aria-label="Featured products">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-bold">
                {picks.length ? "Featured 3D Prints" : "New arrivals"}
              </h2>
              <Link href="/shop" className="text-xs underline">
                Shop all →
              </Link>
            </div>
            <div className="grid auto-cols-[max(7rem,30%)] grid-flow-col items-stretch gap-2 overflow-x-auto pb-2 sm:auto-cols-[23%]">
              {rail.map((product) => (
                <ProductCard key={product.id} product={product} compact />
              ))}
            </div>
          </section>
        )}
      </div>
      {picks.length > 0 && (
        <ProductGrid
          title="New arrivals"
          viewAllHref="/shop?sort=newest"
          products={arrivals}
        />
      )}
      <Footer />
    </main>
  );
}
