import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { connection } from "next/server";
import { CollectionClient } from "@/components/CollectionClient";
import { CollectionBuyingAssistance } from "@/components/CollectionBuyingAssistance";
import { JsonLdScript } from "@/components/JsonLdScript";
import { TransitionLink } from "@/components/TransitionLink";
import { formatINR, getProductsByCategory } from "@/data/products";
import {
  buildBreadcrumbJsonLd,
  buildCollectionJsonLd,
  CATEGORY_DISPLAY_NAMES,
  CATEGORY_SEO,
  getCollectionMetadata,
  normalizeCategorySlug,
} from "@/lib/seo";
import { isCatalogPreviewEnabled } from "@/lib/server/catalog-preview";
import { listPublishedStorefrontProducts } from "@/lib/server/storefront-products";

export function generateStaticParams() {
  return [
    { slug: "racquets" },
    { slug: "shoes" },
    { slug: "bags" },
    { slug: "apparel" },
    { slug: "accessories" },
  ];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const base = getCollectionMetadata(slug);
  if (process.env.GITHUB_PAGES !== "true") {
    await connection();
    if (await isCatalogPreviewEnabled()) {
      return { ...base, robots: { index: false, follow: false } };
    }
  }
  return base;
}

function StaticCollectionShell({ slug }: { slug: string }) {
  const cat = normalizeCategorySlug(slug);
  const heading = cat ? CATEGORY_SEO[cat].displayHeading : slug;
  const desc = cat
    ? CATEGORY_SEO[cat].displayDescription
    : "Browse Feathers Badminton equipment curated by specification.";
  const items = cat ? getProductsByCategory(cat) : [];

  return (
    <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 pt-[56px] sm:pt-[52px] md:pt-[44px] lg:pt-[48px] space-y-6">
      <div className="border-b border-[#111C28]/10 pb-6">
        {cat === "racquets" ? (
          <nav
            aria-label="Breadcrumb"
            className="text-[12px] text-[#475569] mb-2 flex items-center gap-1.5"
          >
            <span>Home</span>
            <span aria-hidden="true">/</span>
            <span className="text-[#111C28] font-medium">Rackets</span>
          </nav>
        ) : (
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-black/50 block mb-1.5">
            FEATHERS COLLECTION · AVAILABILITY
          </span>
        )}
        <h1
          className={
            cat === "racquets"
              ? "text-[28px] sm:text-[36px] font-bold tracking-[-0.03em] leading-[1.08] text-[#111C28]"
              : "text-[28px] sm:text-[36px] font-bold tracking-[-0.03em] leading-none uppercase"
          }
          style={{
            fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
          }}
        >
          {heading}
        </h1>
        <p className="text-[13.5px] sm:text-[14.5px] text-[#475569] mt-2 max-w-2xl leading-relaxed">
          {desc}
        </p>
      </div>

      <div className="grid grid-cols-1 min-[375px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
        {items.map((product) => (
          <article
            key={product.slug}
            className="rounded-xl border border-black/10 bg-white p-3.5 flex flex-col justify-between gap-2"
          >
            <TransitionLink href={`/products/${product.slug}`}>
              <div className="h-[155px] bg-[#F5F6F8] rounded-lg flex items-center justify-center p-3 mb-2">
                {product.front ? (
                  <Image
                    src={product.front}
                    unoptimized={/^https?:\/\//i.test(product.front)}
                    alt={`${product.name.toLowerCase().startsWith(product.brand.toLowerCase()) ? product.name : `${product.brand} ${product.name}`}${[product.specs.weight, product.specs.balance].filter(Boolean).length > 0 ? ` (${[product.specs.weight, product.specs.balance].filter(Boolean).join(", ")})` : ""}`}
                    width={320}
                    height={320}
                    sizes="(max-width: 640px) 44vw, 220px"
                    quality={80}
                    loading="lazy"
                    className="max-h-full max-w-full w-auto h-auto object-contain"
                  />
                ) : (
                  <span className="text-xs font-semibold text-black/50">
                    {product.brand}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-black/50 block">
                {product.brand} · {product.series}
              </span>
              <h2 className="text-[14px] font-semibold text-black mt-0.5 line-clamp-2">
                {product.name}
              </h2>
              {product.description && (
                <p className="text-[11px] text-black/65 mt-1 line-clamp-2">
                  {product.description}
                </p>
              )}
              <p className="text-[13px] font-bold text-black mt-1.5 tabular-nums">
                {formatINR(product.price)}
              </p>
            </TransitionLink>
          </article>
        ))}
      </div>
    </div>
  );
}

async function CollectionContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const isStaticExport = process.env.GITHUB_PAGES === "true";
  if (!isStaticExport) {
    await connection();
  }
  const { slug } = await params;
  if (slug.trim().toLowerCase() === "grips" || slug.trim().toLowerCase() === "grip") {
    permanentRedirect("/collections/accessories?group=Grips");
  }
  const cat = normalizeCategorySlug(slug);
  if (!cat) {
    notFound();
  }

  let initialPool = undefined;
  let jsonLdProducts = getProductsByCategory(cat);

  if (!isStaticExport) {
    const dbProducts = await listPublishedStorefrontProducts({ allowPreview: true }).catch(() => null);
    if (dbProducts !== null) {
      initialPool = dbProducts;
      jsonLdProducts = dbProducts
        .filter((p) => p.category === cat)
        .map((p) => ({
          slug: p.slug,
          name: p.name,
          brand: p.brand,
          series: p.series,
          category: cat,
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
                : ("" as const),
          },
          theme: "light" as const,
          badges: p.badges,
          inStock: p.inStock,
        }));
    }
  }

  const label = CATEGORY_DISPLAY_NAMES[cat];

  return (
    <>
      <JsonLdScript
        data={[
          buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: label, path: `/collections/${cat}` },
          ]),
          buildCollectionJsonLd(cat, jsonLdProducts),
        ]}
      />
      <Suspense fallback={<StaticCollectionShell slug={slug} />}>
        <CollectionClient slug={slug} initialPool={initialPool} />
      </Suspense>
      <CollectionBuyingAssistance slug={slug} />
    </>
  );
}

export default function CollectionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div
      data-theme="light"
      className="min-h-screen bg-white text-black pt-[96px] pb-10 lg:pb-12"
    >
      <Suspense
        fallback={
          <div className="site-container min-h-[820px] type-label">
            LOADING COLLECTION...
          </div>
        }
      >
        <CollectionContent params={params} />
      </Suspense>
    </div>
  );
}
