import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";
import { BrandCard } from "@/components/BrandCard";
import { BrandFeaturedGrid } from "@/components/brands/BrandFeaturedGrid";
import { TransitionLink } from "@/components/TransitionLink";
import { getProductsByCategory, type Product } from "@/data/products";
import { SITE_URL } from "@/lib/seo";
import { isCatalogPreviewEnabled } from "@/lib/server/catalog-preview";
import { listCatalogBrands } from "@/lib/server/catalog-taxonomy-service";
import { listPublishedStorefrontProducts } from "@/lib/server/storefront-products";

export async function generateMetadata(): Promise<Metadata> {
  const base: Metadata = {
    title: "Brands | FEATHERS Badminton",
    description:
      "Discover premium badminton brands and equipment at FEATHERS. Shop Yonex rackets, shoes, bags and accessories.",
    metadataBase: new URL(SITE_URL),
    openGraph: {
      title: "Brands | FEATHERS Badminton",
      description:
        "Discover premium badminton brands and equipment at FEATHERS. Shop Yonex rackets, shoes, bags and accessories.",
      type: "website",
    },
  };
  if (process.env.GITHUB_PAGES !== "true") {
    await connection();
    if (await isCatalogPreviewEnabled()) {
      return { ...base, robots: { index: false, follow: false } };
    }
  }
  return base;
}

interface BrandInfo {
  slug: string;
  name: string;
  productCount: number;
  description: string;
}

const BRAND_CATEGORIES = [
  { name: "Rackets", category: "racquets", cta: "Shop rackets" },
  { name: "Court shoes", category: "shoes", cta: "Shop court shoes" },
  { name: "Kit bags", category: "bags", cta: "Shop kit bags" },
  { name: "Accessories", category: "accessories", cta: "Shop accessories" },
  { name: "Apparel", category: "apparel", cta: "Shop apparel" },
] as const;

function getBrandDescription(brandName: string): string {
  const descriptions: Record<string, string> = {
    yonex:
      "Tournament-grade badminton rackets, court shoes, bags and accessories engineered for speed, power and control.",
    victor: "Precision badminton gear engineered for competitive performance.",
    "li-ning":
      "Competitive badminton equipment crafted for high-speed rallies.",
    ashaway: "Specialized shuttlecocks and strings for serious players.",
  };

  return (
    descriptions[brandName.toLowerCase()] ||
    "Premium badminton equipment and court essentials."
  );
}

function toBrandSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function BrandsContent() {
  const isStaticExport = process.env.GITHUB_PAGES === "true";
  let allProducts: Product[] = [];

  const hiddenBrandSlugs = new Set<string>(["brand-pending"]);

  if (!isStaticExport) {
    await connection();
    const [liveProducts, taxonomyBrands] = await Promise.all([
      listPublishedStorefrontProducts({ allowPreview: true }).catch(() => null),
      listCatalogBrands().catch(() => null),
    ]);
    if (taxonomyBrands) {
      for (const b of taxonomyBrands) {
        if (!b.isVisible || b.isArchived) {
          hiddenBrandSlugs.add(toBrandSlug(b.slug || b.name));
        }
      }
    }
    if (liveProducts !== null) {
      allProducts = liveProducts
        .filter((p) => !hiddenBrandSlugs.has(toBrandSlug(p.brand)))
        .map((p) => ({
        slug: p.slug,
        name: p.name,
        brand: p.brand,
        series: p.series,
        category:
          p.category === "racquets" ||
          p.category === "shoes" ||
          p.category === "bags" ||
          p.category === "apparel"
            ? p.category
            : "accessories",
        description: p.description,
        price: p.pricePaise / 100,
        compareAtPrice: p.compareAtPricePaise
          ? p.compareAtPricePaise / 100
          : undefined,
        front: p.images[0] ?? "",
        back: p.images[1] ?? p.images[0] ?? "",
        gallery: p.images,
        colours: [],
        sizes: [],
        specs: {
          weight: p.specs.weight,
          balance: p.specs.balance,
          flex: p.specs.flex,
          level:
            p.specs.level === "Beginner" ||
            p.specs.level === "Intermediate" ||
            p.specs.level === "Advanced" ||
            p.specs.level === "Pro"
              ? p.specs.level
              : "",
        },
        theme: "light",
        badges: p.badges,
        inStock: p.inStock,
      }));
    }
  }

  if (isStaticExport) {
    allProducts = [
      ...getProductsByCategory("racquets"),
      ...getProductsByCategory("shoes"),
      ...getProductsByCategory("bags"),
      ...getProductsByCategory("accessories"),
      ...getProductsByCategory("apparel"),
    ];
  }

  const brandMap = new Map<string, { name: string; count: number }>();

  for (const product of allProducts) {
    const key = toBrandSlug(product.brand);
    const existing = brandMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      brandMap.set(key, { name: product.brand, count: 1 });
    }
  }

  const brands: BrandInfo[] = Array.from(brandMap.entries())
    .map(([slug, { name, count }]) => ({
      slug,
      name,
      productCount: count,
      description: getBrandDescription(name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const isSingleBrand = brands.length === 1;
  const featuredBrand = isSingleBrand ? brands[0] : null;

  if (isSingleBrand && featuredBrand) {
    const brandProducts = allProducts.filter(
      (p) => p.brand.toLowerCase() === featuredBrand.slug
    );

    const heroRacket =
      brandProducts.find((p) => p.category === "racquets" && p.front) ??
      brandProducts[0];
    const heroShoe = brandProducts.find(
      (p) => p.category === "shoes" && p.front
    );
    const heroBag = brandProducts.find(
      (p) => p.category === "bags" && p.front
    );

    const categoryCards = BRAND_CATEGORIES.map((meta) => {
      const catProducts = brandProducts.filter(
        (p) => p.category === meta.category
      );
      const rep = catProducts.find((p) => p.front) ?? catProducts[0];
      return {
        ...meta,
        count: catProducts.length,
        image: rep?.front ?? "",
        imageAlt: rep ? `${rep.brand} ${rep.name}` : `${featuredBrand.name} ${meta.name}`,
      };
    }).filter((c) => c.count > 0);

    const featuredSlugs = [
      brandProducts.find((p) => p.category === "racquets")?.slug,
      brandProducts.find((p) => p.category === "shoes")?.slug,
      brandProducts.find((p) => p.category === "bags")?.slug,
      brandProducts.find((p) => p.category === "accessories")?.slug ??
        brandProducts.find((p) => p.category === "apparel")?.slug,
    ].filter((s): s is string => Boolean(s));

    return (
      <div
        data-theme="light"
        className="min-h-screen bg-white text-[#111C28] pt-[144px] sm:pt-[140px] pb-12 lg:pb-16 space-y-12 lg:space-y-14"
      >
        {/* Featured Brand Hero */}
        <section className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10">
          <div className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-6 sm:p-8 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <nav
                aria-label="Breadcrumb"
                className="text-[12px] text-[#475569] flex items-center gap-1.5"
              >
                <TransitionLink
                  href="/"
                  className="hover:text-[#111C28] transition-colors"
                >
                  Home
                </TransitionLink>
                <span aria-hidden="true">/</span>
                <span className="text-[#111C28] font-medium">Brands</span>
              </nav>

              {/* Clean typographic brand identity (no fabricated brand logo file) */}
              <div className="inline-flex items-center px-3 py-1 rounded-full border border-[#111C28]/15 bg-white text-[11px] font-bold tracking-[0.12em] uppercase text-[#162332]">
                {featuredBrand.name}
              </div>

              <div className="space-y-3">
                <h1
                  className="text-[36px] sm:text-[46px] lg:text-[54px] font-bold tracking-[-0.03em] leading-[1.06] text-[#111C28]"
                  style={{
                    fontFamily:
                      'var(--font-inter-tight), "Inter Tight", sans-serif',
                  }}
                >
                  {featuredBrand.name}
                </h1>
                <p className="text-[15px] sm:text-[16.5px] text-[#475569] max-w-xl leading-relaxed">
                  {getBrandDescription(featuredBrand.name)}
                </p>
                <p className="text-[13px] font-semibold text-[#162332] tabular-nums">
                  {featuredBrand.productCount}{" "}
                  {featuredBrand.productCount === 1 ? "product" : "products"}{" "}
                  available across {categoryCards.length} categories
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <TransitionLink
                  href={`/brands/${featuredBrand.slug}`}
                  className="min-h-[46px] px-7 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[14px] font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <span>Explore collection</span>
                  <span aria-hidden="true">→</span>
                </TransitionLink>
              </div>
            </div>

            {/* Right Column: Authentic Product Composition */}
            <div className="lg:col-span-6 grid grid-cols-2 gap-3.5 sm:gap-4 items-stretch">
              {heroRacket && heroRacket.front && (
                <TransitionLink
                  href={`/products/${heroRacket.slug}`}
                  className="group col-span-1 row-span-2 rounded-2xl border border-[#111C28]/10 bg-white p-4 sm:p-5 flex flex-col justify-between min-h-[240px] sm:min-h-[300px] hover:border-[#111C28]/25 transition-colors"
                >
                  <div className="relative flex-1 w-full min-h-[170px] sm:min-h-[220px]">
                    <Image
                      src={heroRacket.front}
                      unoptimized={/^https?:\/\//i.test(heroRacket.front)}
                      alt={`${heroRacket.brand} ${heroRacket.name}`}
                      fill
                      sizes="(max-width: 1024px) 44vw, 300px"
                      priority
                      className="object-contain object-center transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </div>
                  <div className="pt-3 border-t border-[#111C28]/8">
                    <p className="text-[11px] font-medium text-[#475569]">
                      {heroRacket.series}
                    </p>
                    <p className="text-[13px] font-semibold text-[#111C28] truncate">
                      {heroRacket.name}
                    </p>
                  </div>
                </TransitionLink>
              )}

              {heroShoe && heroShoe.front && (
                <TransitionLink
                  href={`/products/${heroShoe.slug}`}
                  className="group rounded-2xl border border-[#111C28]/10 bg-white p-3.5 sm:p-4 flex flex-col justify-between min-h-[138px] hover:border-[#111C28]/25 transition-colors"
                >
                  <div className="relative h-24 sm:h-28 w-full">
                    <Image
                      src={heroShoe.front}
                      unoptimized={/^https?:\/\//i.test(heroShoe.front)}
                      alt={`${heroShoe.brand} ${heroShoe.name}`}
                      fill
                      sizes="(max-width: 1024px) 40vw, 240px"
                      className="object-contain object-center transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </div>
                  <p className="text-[12.5px] font-semibold text-[#111C28] truncate pt-2">
                    {heroShoe.name}
                  </p>
                </TransitionLink>
              )}

              {heroBag && heroBag.front && (
                <TransitionLink
                  href={`/products/${heroBag.slug}`}
                  className="group rounded-2xl border border-[#111C28]/10 bg-white p-3.5 sm:p-4 flex flex-col justify-between min-h-[138px] hover:border-[#111C28]/25 transition-colors"
                >
                  <div className="relative h-24 sm:h-28 w-full">
                    <Image
                      src={heroBag.front}
                      unoptimized={/^https?:\/\//i.test(heroBag.front)}
                      alt={`${heroBag.brand} ${heroBag.name}`}
                      fill
                      sizes="(max-width: 1024px) 40vw, 240px"
                      className="object-contain object-center transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </div>
                  <p className="text-[12.5px] font-semibold text-[#111C28] truncate pt-2">
                    {heroBag.name}
                  </p>
                </TransitionLink>
              )}
            </div>
          </div>
        </section>

        {/* Shop by Category (balanced 5-column desktop grid) */}
        <section
          aria-label="Shop by category"
          className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 space-y-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                className="text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#111C28]"
                style={{
                  fontFamily:
                    'var(--font-inter-tight), "Inter Tight", sans-serif',
                }}
              >
                Shop by category
              </h2>
              <p className="text-[13.5px] sm:text-[14.5px] text-[#475569] mt-1">
                Browse {featuredBrand.name} equipment by category.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5">
            {categoryCards.map((cat, idx) => (
              <TransitionLink
                key={cat.category}
                href={`/brands/${featuredBrand.slug}?category=${cat.category}`}
                className={`group rounded-2xl border border-[#111C28]/12 bg-white hover:border-[#162332]/35 hover:shadow-[0_10px_24px_rgba(17,28,40,0.06)] transition-all overflow-hidden flex flex-col cursor-pointer ${
                  categoryCards.length === 5 && idx === 4
                    ? "col-span-2 sm:col-span-1"
                    : ""
                }`}
              >
                <div className="relative h-36 sm:h-40 w-full bg-[#F7F8FA] border-b border-[#111C28]/8 p-3.5 flex items-center justify-center overflow-hidden">
                  {cat.image && (
                    <Image
                      src={cat.image}
                      unoptimized={/^https?:\/\//i.test(cat.image)}
                      alt={cat.imageAlt}
                      fill
                      sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 260px"
                      className="object-contain object-center p-3 transition-transform duration-300 group-hover:scale-[1.06]"
                    />
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                  <div>
                    <h3 className="text-[15.5px] font-bold text-[#111C28]">
                      {cat.name}
                    </h3>
                    <p className="text-[12.5px] text-[#475569] mt-0.5 tabular-nums">
                      {cat.count} {cat.count === 1 ? "product" : "products"}
                    </p>
                  </div>

                  <span className="text-[12.5px] font-semibold text-[#162332] inline-flex items-center gap-1.5 group-hover:gap-2 transition-all">
                    <span>{cat.cta}</span>
                    <span aria-hidden="true">→</span>
                  </span>
                </div>
              </TransitionLink>
            ))}
          </div>
        </section>

        {/* Featured Yonex Collection using existing CollectionProductCard */}
        <BrandFeaturedGrid
          brandName={featuredBrand.name}
          initialSlugs={featuredSlugs}
          totalBrandCount={featuredBrand.productCount}
        />
      </div>
    );
  }

  // Multi-brand grid layout (preserved for catalog expansion)
  return (
    <div
      data-theme="light"
      className="min-h-screen bg-white text-[#111C28] pt-[144px] sm:pt-[140px] pb-12 lg:pb-16 space-y-12"
    >
      <section className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10">
        <div className="text-center space-y-4 mb-10">
          <h1
            className="text-[32px] sm:text-[44px] lg:text-[52px] font-bold tracking-[-0.03em] leading-[1.1] text-[#111C28]"
            style={{
              fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
            }}
          >
            Badminton brands
          </h1>
          <p className="text-[15px] sm:text-[16px] text-[#475569] max-w-2xl mx-auto leading-relaxed">
            Explore authentic badminton equipment from trusted manufacturers across
            rackets, court shoes, bags and accessories.
          </p>
        </div>

        <div className="grid grid-cols-1 min-[500px]:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
          {brands.map((brand) => (
            <BrandCard
              key={brand.slug}
              slug={brand.slug}
              name={brand.name}
              productCount={brand.productCount}
              description={brand.description}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

export default function BrandsPage() {
  return (
    <Suspense
      fallback={
        <div
          data-theme="light"
          className="min-h-screen bg-white text-[#111C28] pt-[144px] sm:pt-[140px] pb-12 lg:pb-16 px-6 lg:px-10"
        >
          <div className="w-full max-w-[1580px] mx-auto h-64 rounded-2xl bg-[#F7F8FA] animate-pulse" />
        </div>
      }
    >
      <BrandsContent />
    </Suspense>
  );
}
