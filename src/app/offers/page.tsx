import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { OffersClient } from "@/components/offers/OffersClient";
import { getProductsByCategory, type Product } from "@/data/products";
import {
  mapStaticProductToFilterable,
  type FilterableProduct,
} from "@/lib/collectionFilter";
import { SITE_URL } from "@/lib/seo";
import { isCatalogPreviewEnabled } from "@/lib/server/catalog-preview";
import { listPublishedStorefrontProducts } from "@/lib/server/storefront-products";

export async function generateMetadata(): Promise<Metadata> {
  const base: Metadata = {
    title: "Special Offers | FEATHERS Badminton",
    description:
      "Discover special offers and discounted badminton equipment at FEATHERS. Save on premium rackets, shoes, bags and accessories.",
    metadataBase: new URL(SITE_URL),
    openGraph: {
      title: "Special Offers | FEATHERS Badminton",
      description:
        "Discover special offers and discounted badminton equipment at FEATHERS. Save on premium rackets, shoes, bags and accessories.",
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

async function OffersContent() {
  const isStaticExport = process.env.GITHUB_PAGES === "true";
  let initialDiscounted: FilterableProduct[] = [];

  if (!isStaticExport) {
    await connection();
    const liveProducts = await listPublishedStorefrontProducts({ allowPreview: true }).catch(() => null);
    if (liveProducts !== null) {
      initialDiscounted = liveProducts.filter(
        (p) => p.compareAtPricePaise && p.compareAtPricePaise > p.pricePaise
      );
    }
  }

  if (isStaticExport) {
    const allProducts: Product[] = [
      ...getProductsByCategory("racquets"),
      ...getProductsByCategory("shoes"),
      ...getProductsByCategory("bags"),
      ...getProductsByCategory("accessories"),
      ...getProductsByCategory("apparel"),
    ];
    initialDiscounted = allProducts
      .filter(
        (product) =>
          product.compareAtPrice && product.compareAtPrice > product.price
      )
      .map(mapStaticProductToFilterable);
  }

  return <OffersClient initialDiscounted={initialDiscounted} />;
}

export default function OffersPage() {
  return (
    <div
      data-theme="light"
      className="min-h-screen bg-white text-[#111C28] pt-[144px] sm:pt-[140px] pb-12 lg:pb-16"
    >
      <Suspense
        fallback={
          <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 h-64 rounded-2xl bg-[#F7F8FA] animate-pulse" />
        }
      >
        <OffersContent />
      </Suspense>
    </div>
  );
}
