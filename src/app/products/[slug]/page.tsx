import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PRODUCTS, getProductBySlug } from "@/data/products";
import { ProductDetailClient } from "@/components/ProductDetailClient";
import { JsonLdScript } from "@/components/JsonLdScript";
import {
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  CATEGORY_DISPLAY_NAMES,
  getProductMetadata,
} from "@/lib/seo";
import {
  PREVIEW_DRAFT_BADGE,
  SHOWCASE_VIEW_ONLY_BADGE,
} from "@/lib/server/catalog-preview";
import {
  getPublishedStorefrontProductBySlug,
  listPublishedStorefrontProducts,
} from "@/lib/server/storefront-products";
import type { FilterableProduct } from "@/lib/collectionFilter";
import { mapStaticProductToFilterable } from "@/lib/collectionFilter";

const IS_STATIC_EXPORT = process.env.GITHUB_PAGES === "true";

async function resolveProductAndRelated(slug: string): Promise<{
  product: ReturnType<typeof getProductBySlug> | null;
  relatedProducts: FilterableProduct[];
  liveAvailableSlugs: string[] | null;
}> {
  if (IS_STATIC_EXPORT) {
    const prod = getProductBySlug(slug) ?? null;
    const pool = PRODUCTS.map(mapStaticProductToFilterable);
    return {
      product: prod,
      relatedProducts: prod
        ? pool.filter((p) => p.category === prod.category && p.slug !== prod.slug).slice(0, 4)
        : [],
      liveAvailableSlugs: null,
    };
  }
  const [dbRes, livePool] = await Promise.all([
    getPublishedStorefrontProductBySlug(slug, { allowPreview: true }),
    listPublishedStorefrontProducts({ allowPreview: true }).catch(() => []),
  ]);
  const product = dbRes?.product ?? null;
  if (!product) {
    return { product: null, relatedProducts: [], liveAvailableSlugs: [] };
  }
  const sameCat = livePool.filter(
    (p) => p.category === product.category && p.slug !== product.slug
  );
  const relatedProducts =
    product.category === "racquets"
      ? [...sameCat]
          .sort((a, b) => {
            const score = (p: FilterableProduct) =>
              (p.specs.playStyle === product.specs.playStyle ? 2 : 0) +
              (p.specs.balance === product.specs.balance ? 1 : 0);
            return score(b) - score(a);
          })
          .slice(0, 4)
      : sameCat.slice(0, 4);

  return {
    product,
    relatedProducts,
    liveAvailableSlugs: livePool.map((p) => p.slug),
  };
}

export function generateStaticParams() {
  // Next.js 16 Cache Components requires at least one entry; in DB mode a sentinel
  // avoids baking static demo product pages into the production build.
  return IS_STATIC_EXPORT
    ? PRODUCTS.map((p) => ({ slug: p.slug }))
    : [{ slug: "__catalogue-shell" }];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (IS_STATIC_EXPORT) {
    const staticFallback = getProductBySlug(slug);
    if (!staticFallback) {
      return {
        title: "Product Not Found | FEATHERS BADMINTON",
        robots: { index: false, follow: false },
      };
    }
    return getProductMetadata(staticFallback);
  }

  await connection();
  const dbRes = await getPublishedStorefrontProductBySlug(slug, { allowPreview: true }).catch(() => null);
  const resolved = dbRes?.product;
  if (!resolved) {
    return {
      title: "Product Not Found | FEATHERS BADMINTON",
      robots: { index: false, follow: false },
    };
  }
  const baseMeta = getProductMetadata(resolved);
  if (dbRes?.liveMeta.seoTitle) {
    baseMeta.title = dbRes.liveMeta.seoTitle;
  }
  if (dbRes?.liveMeta.seoDescription) {
    baseMeta.description = dbRes.liveMeta.seoDescription;
  }
  if (
    resolved.badges.includes(PREVIEW_DRAFT_BADGE) ||
    resolved.badges.includes(SHOWCASE_VIEW_ONLY_BADGE)
  ) {
    baseMeta.robots = { index: false, follow: false };
  }
  return baseMeta;
}

async function ProductContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  if (!IS_STATIC_EXPORT) {
    await connection();
  }
  const { slug } = await params;
  const { product, relatedProducts, liveAvailableSlugs } =
    await resolveProductAndRelated(slug);
  if (!product) {
    notFound();
  }

  const categoryName = CATEGORY_DISPLAY_NAMES[product.category];
  return (
    <>
      <JsonLdScript
        data={[
          buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: categoryName, path: `/collections/${product.category}` },
            { name: product.name, path: `/products/${product.slug}` },
          ]),
          buildProductJsonLd({ product }),
        ]}
      />
      <ProductDetailClient
        product={product}
        relatedProducts={relatedProducts}
        liveAvailableSlugs={liveAvailableSlugs}
      />
    </>
  );
}

export default function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div
      data-theme="light"
      className="min-h-screen bg-white text-black pt-[96px] pb-12"
    >
      <Suspense
        fallback={
          <div className="site-container type-label">LOADING PRODUCT...</div>
        }
      >
        <ProductContent params={params} />
      </Suspense>
    </div>
  );
}
