import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { TransitionLink } from "@/components/TransitionLink";
import { CollectionClient } from "@/components/CollectionClient";
import { PRODUCTS, getProductsByCategory, type Product } from "@/data/products";
import { SITE_URL } from "@/lib/seo";
import { isCatalogPreviewEnabled } from "@/lib/server/catalog-preview";
import { listCatalogBrands } from "@/lib/server/catalog-taxonomy-service";
import { listPublishedStorefrontProducts } from "@/lib/server/storefront-products";

interface BrandPageProps {
  params: Promise<{ slug: string }>;
}

function toBrandSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getStaticCatalogProducts(): Product[] {
  return [
    ...getProductsByCategory("racquets"),
    ...getProductsByCategory("shoes"),
    ...getProductsByCategory("bags"),
    ...getProductsByCategory("accessories"),
    ...getProductsByCategory("apparel"),
  ];
}

async function resolveBrandMeta(slug: string): Promise<{
  name: string;
  productCount: number;
  initialPool?: Awaited<ReturnType<typeof listPublishedStorefrontProducts>>;
} | null> {
  const target = toBrandSlug(decodeURIComponent(slug));
  const isStaticExport = process.env.GITHUB_PAGES === "true";

  if (!isStaticExport) {
    await connection();
    const [liveProducts, taxonomyBrands] = await Promise.all([
      listPublishedStorefrontProducts({ allowPreview: true }).catch(() => null),
      listCatalogBrands().catch(() => null),
    ]);
    const hiddenBrandSlugs = new Set<string>(["brand-pending"]);
    if (taxonomyBrands) {
      for (const b of taxonomyBrands) {
        if (!b.isVisible || b.isArchived) {
          hiddenBrandSlugs.add(toBrandSlug(b.slug || b.name));
        }
      }
    }
    if (hiddenBrandSlugs.has(target)) {
      return null;
    }
    if (liveProducts !== null) {
      const matched = liveProducts.filter((p) => toBrandSlug(p.brand) === target);
      if (matched.length === 0) return null;
      return {
        name: matched[0].brand,
        productCount: matched.length,
        initialPool: liveProducts,
      };
    }
    return null;
  }

  const allProducts = getStaticCatalogProducts();
  const matched = allProducts.filter((p) => toBrandSlug(p.brand) === target);
  if (matched.length === 0) {
    return null;
  }
  return {
    name: matched[0].brand,
    productCount: matched.length,
  };
}

function getBrandDescription(brandName: string): string {
  const descriptions: Record<string, string> = {
    yonex:
      "World-class badminton rackets, court shoes, kit bags and court essentials trusted by competitive and club players.",
    victor:
      "Precision badminton equipment engineered for performance and consistency across all levels of play.",
    "li-ning":
      "Competitive badminton equipment combining speed, stability and tournament engineering.",
    ashaway:
      "Renowned badminton strings and shuttlecocks trusted by serious players and clubs.",
  };

  return (
    descriptions[brandName.toLowerCase()] ||
    `Explore ${brandName} badminton rackets, shoes, bags and court accessories.`
  );
}

function BrandHeader({
  brandName,
  productCount,
}: {
  brandName: string;
  productCount: number;
}) {
  return (
    <div className="border-b border-[#111C28]/10 pb-6">
      <nav
        aria-label="Breadcrumb"
        className="text-[12px] text-[#475569] mb-3 flex items-center gap-1.5"
      >
        <TransitionLink
          href="/"
          className="hover:text-[#111C28] transition-colors"
        >
          Home
        </TransitionLink>
        <span aria-hidden="true">/</span>
        <TransitionLink
          href="/brands"
          className="hover:text-[#111C28] transition-colors"
        >
          Brands
        </TransitionLink>
        <span aria-hidden="true">/</span>
        <span className="text-[#111C28] font-medium">{brandName}</span>
      </nav>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <h1
            className="text-[28px] sm:text-[36px] font-bold tracking-[-0.03em] leading-[1.08] text-[#111C28] mb-2"
            style={{
              fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
            }}
          >
            {brandName}
          </h1>
          <p className="text-[13.5px] sm:text-[14.5px] text-[#475569] leading-relaxed">
            {getBrandDescription(brandName)}
          </p>
          <p className="text-[12.5px] text-[#475569] mt-2.5 font-medium tabular-nums">
            {productCount} {productCount === 1 ? "product" : "products"} available
          </p>
        </div>

        <TransitionLink
          href="/brands"
          className="self-start sm:self-auto inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full border border-[#111C28]/25 text-[#111C28] hover:border-[#111C28] hover:bg-[#F7F8FA] text-[12.5px] font-semibold transition-colors"
        >
          ← All brands
        </TransitionLink>
      </div>
    </div>
  );
}

function BrandGridSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <div
            key={n}
            className="h-9 w-28 rounded-full bg-[#F7F8FA] border border-[#111C28]/10 animate-pulse"
          />
        ))}
      </div>
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <div className="hidden lg:block w-[235px] h-[420px] rounded-xl bg-[#F7F8FA] border border-[#111C28]/10 animate-pulse shrink-0" />
        <div className="flex-1 w-full grid grid-cols-1 min-[375px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div
              key={n}
              className="h-80 rounded-2xl bg-[#F7F8FA] border border-[#111C28]/10 animate-pulse"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function BrandPageSkeleton() {
  return (
    <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 space-y-6">
      <div className="border-b border-[#111C28]/10 pb-6 space-y-3">
        <div className="h-4 w-40 rounded bg-[#F7F8FA] animate-pulse" />
        <div className="h-10 w-52 rounded-lg bg-[#F7F8FA] animate-pulse" />
        <div className="h-4 w-full max-w-xl rounded bg-[#F7F8FA] animate-pulse" />
      </div>
      <BrandGridSkeleton />
    </div>
  );
}

export async function generateStaticParams() {
  const brands = new Set(PRODUCTS.map((p) => toBrandSlug(p.brand)));
  return Array.from(brands).map((brand) => ({ slug: brand }));
}

export async function generateMetadata({
  params,
}: BrandPageProps): Promise<Metadata> {
  const { slug } = await params;
  const resolved = await resolveBrandMeta(slug).catch(() => null);
  const brandName = resolved?.name ?? slug;

  const base: Metadata = {
    title: `${brandName} Badminton Equipment | FEATHERS`,
    description: `Shop ${brandName} badminton rackets, shoes, bags and accessories at FEATHERS.`,
    metadataBase: new URL(SITE_URL),
    openGraph: {
      title: `${brandName} Badminton Equipment | FEATHERS`,
      description: `Shop ${brandName} badminton rackets, shoes, bags and accessories at FEATHERS.`,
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

async function BrandContent({ params }: BrandPageProps) {
  if (process.env.GITHUB_PAGES !== "true") {
    await connection();
  }
  const { slug } = await params;
  const resolved = await resolveBrandMeta(slug);

  if (!resolved) {
    notFound();
  }

  return (
    <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 space-y-6">
      <BrandHeader
        brandName={resolved.name}
        productCount={resolved.productCount}
      />

      <Suspense fallback={<BrandGridSkeleton />}>
        <CollectionClient
          slug="all"
          scopedBrand={resolved.name}
          initialPool={resolved.initialPool}
          hideHeader
        />
      </Suspense>
    </div>
  );
}

export default function BrandPage({ params }: BrandPageProps) {
  return (
    <div
      data-theme="light"
      className="min-h-screen bg-white text-[#111C28] pt-[144px] sm:pt-[140px] pb-10 lg:pb-12"
    >
      <Suspense fallback={<BrandPageSkeleton />}>
        <BrandContent params={params} />
      </Suspense>
    </div>
  );
}
