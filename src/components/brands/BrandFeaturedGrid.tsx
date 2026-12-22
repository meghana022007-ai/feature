"use client";

import React, { useEffect, useState } from "react";
import { PRODUCTS, type Product } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { CollectionProductCard } from "@/components/CollectionProductCard";
import { QuickViewDrawer } from "@/components/QuickViewDrawer";
import { TransitionLink } from "@/components/TransitionLink";
import {
  mapStaticProductToFilterable,
  type FilterableProduct,
} from "@/lib/collectionFilter";

interface BrandFeaturedGridProps {
  brandName: string;
  initialSlugs: string[];
  totalBrandCount: number;
}

export function BrandFeaturedGrid({
  brandName,
  initialSlugs,
  totalBrandCount,
}: BrandFeaturedGridProps) {
  const { wishlistSlugs, toggleWishlist, isCompared, toggleCompare } =
    useMotionContext();
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(
    null
  );

  const initialItems = React.useMemo(
    () =>
      initialSlugs
        .map((slug) => PRODUCTS.find((p) => p.slug === slug))
        .filter((p): p is Product => Boolean(p))
        .map(mapStaticProductToFilterable),
    [initialSlugs]
  );

  const [items, setItems] = useState<FilterableProduct[]>(initialItems);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/products?brand=${encodeURIComponent(brandName)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (controller.signal.aborted || !Array.isArray(json?.products)) return;
        const bySlug = new Map<string, FilterableProduct>(
          (json.products as FilterableProduct[]).map((p) => [p.slug, p])
        );
        const synced = initialSlugs
          .map((slug) => bySlug.get(slug))
          .filter((p): p is FilterableProduct => Boolean(p));
        if (synced.length > 0) {
          setItems(synced);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [brandName, initialSlugs]);

  if (items.length === 0) return null;

  return (
    <section
      aria-label={`Featured ${brandName} equipment`}
      className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 pt-10 lg:pt-12 border-t border-[#111C28]/10 space-y-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            className="text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#111C28]"
            style={{
              fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
            }}
          >
            Featured {brandName} equipment
          </h2>
          <p className="text-[13.5px] sm:text-[14.5px] text-[#475569] mt-1">
            Popular rackets, shoes, bags and accessories from the {brandName} line.
          </p>
        </div>

        <TransitionLink
          href={`/brands/${brandName.toLowerCase()}`}
          className="text-[13px] font-semibold text-[#162332] hover:underline underline-offset-4 inline-flex items-center gap-1"
        >
          <span>View all {totalBrandCount} products</span>
          <span aria-hidden="true">→</span>
        </TransitionLink>
      </div>

      <div className="grid grid-cols-1 min-[375px]:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 items-stretch">
        {items.map((product) => (
          <CollectionProductCard
            key={product.slug}
            product={product}
            isWishlisted={wishlistSlugs.includes(product.slug)}
            isCompared={isCompared(product.slug)}
            onToggleWishlist={toggleWishlist}
            onToggleCompare={toggleCompare}
            onQuickView={(prod) => setQuickViewProduct(prod)}
          />
        ))}
      </div>

      <QuickViewDrawer
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </section>
  );
}
