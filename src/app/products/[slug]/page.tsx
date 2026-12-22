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
import { PREVIEW_DRAFT_BADGE } from "@/lib/server/catalog-preview";
import { getPublishedStorefrontProductBySlug } from "@/lib/server/storefront-products";

const IS_STATIC_EXPORT = process.env.GITHUB_PAGES === "true";

async function resolveProductForPage(slug: string) {
  if (IS_STATIC_EXPORT) {
    return getProductBySlug(slug) ?? null;
  }
  const dbRes = await getPublishedStorefrontProductBySlug(slug, { allowPreview: true });
  return dbRes?.product ?? null;
}

export function generateStaticParams() {
  return PRODUCTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const staticFallback = getProductBySlug(slug);
  if (
    IS_STATIC_EXPORT ||
    (!process.env.DATABASE_URL && process.env.NODE_ENV === "production")
  ) {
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
  if (resolved.badges.includes(PREVIEW_DRAFT_BADGE)) {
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
  const product = await resolveProductForPage(slug);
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
      <ProductDetailClient product={product} />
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
