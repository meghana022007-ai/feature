"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { formatINR, type Product } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { OfferCard } from "@/components/OfferCard";
import { QuickViewDrawer } from "@/components/QuickViewDrawer";
import { TransitionLink } from "@/components/TransitionLink";
import {
  filterAndSortProducts,
  createEmptyFilterState,
  type FilterableProduct,
  type SortOption,
} from "@/lib/collectionFilter";

const CATEGORY_LABELS: Record<string, string> = {
  racquets: "Rackets",
  shoes: "Court shoes",
  bags: "Kit bags",
  accessories: "Accessories",
  apparel: "Apparel",
};

const CATEGORY_ORDER = ["racquets", "shoes", "bags", "accessories", "apparel"];

interface OffersClientProps {
  initialDiscounted: FilterableProduct[];
}

export function OffersClient({ initialDiscounted }: OffersClientProps) {
  const { wishlistSlugs, toggleWishlist, isCompared, toggleCompare } =
    useMotionContext();

  const [pool, setPool] = useState<FilterableProduct[]>(initialDiscounted);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [sort, setSort] = useState<SortOption>("discount_desc");
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(
    null
  );

  // Sync live discounted catalogue from /api/products
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/products", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (controller.signal.aborted || !Array.isArray(json?.products)) return;
        const discounted = (json.products as FilterableProduct[]).filter(
          (p) => p.compareAtPricePaise && p.compareAtPricePaise > p.pricePaise
        );
        setPool(discounted);
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  const categories = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of pool) {
      const cat = p.category.toLowerCase();
      counts[cat] = (counts[cat] ?? 0) + 1;
    }
    const ordered = Object.keys(counts)
      .filter((k) => (counts[k] ?? 0) > 0)
      .sort((a, b) => {
        const ia = CATEGORY_ORDER.indexOf(a);
        const ib = CATEGORY_ORDER.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });

    return [
      { id: "all", label: "All offers", count: pool.length },
      ...ordered.map((id) => ({
        id,
        label: CATEGORY_LABELS[id] ?? id,
        count: counts[id] ?? 0,
      })),
    ];
  }, [pool]);

  const effectiveCategory = categories.some((c) => c.id === selectedCategory)
    ? selectedCategory
    : "all";

  const { products: displayedProducts, facets } = useMemo(() => {
    const state = createEmptyFilterState(effectiveCategory);
    state.sort = sort;
    return filterAndSortProducts(pool, state);
  }, [effectiveCategory, pool, sort]);

  // Featured discounted items for compact promotional hero visual
  const heroItems = useMemo(() => {
    const state = createEmptyFilterState("all");
    state.sort = "discount_desc";
    return filterAndSortProducts(pool, state)
      .products.filter((p) => Boolean(p.images[0]))
      .slice(0, 3);
  }, [pool]);

  return (
    <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 space-y-8 lg:space-y-10">
      {/* Compact Promotional Hero */}
      <section className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6 space-y-4">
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
            <span className="text-[#111C28] font-medium">Offers</span>
          </nav>

          <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#D95D39]/12 border border-[#D95D39]/25 text-[#B94624] text-[11px] font-semibold tracking-[0.04em] uppercase">
            Special offers
          </span>

          <h1
            className="text-[32px] sm:text-[42px] lg:text-[48px] font-bold tracking-[-0.03em] leading-[1.08] text-[#111C28]"
            style={{
              fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
            }}
          >
            Seasonal savings on badminton essentials.
          </h1>

          <p className="text-[14.5px] sm:text-[15.5px] text-[#475569] max-w-xl leading-relaxed">
            Shop verified markdowns across authentic tournament rackets, court
            footwear and kit bags while current stock lasts.
          </p>

          {pool.length > 0 && (
            <div className="pt-1">
              <a
                href="#offers-catalogue"
                className="min-h-[44px] px-6 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <span>Shop {pool.length} offers</span>
                <span aria-hidden="true">→</span>
              </a>
            </div>
          )}
        </div>

        {/* Visual Showcase of Genuine Discounted Products */}
        {heroItems.length > 0 && (
          <div className="lg:col-span-6 grid grid-cols-3 gap-3 sm:gap-4 items-stretch">
            {heroItems.map((item) => {
              const priceInr = (item.pricePaise / 100);
              const compareInr = item.compareAtPricePaise
                ? (item.compareAtPricePaise / 100)
                : priceInr;
              const pct =
                compareInr > priceInr
                  ? Math.round(((compareInr - priceInr) / compareInr) * 100)
                  : 0;
              return (
                <TransitionLink
                  key={item.slug}
                  href={`/products/${item.slug}`}
                  className="group rounded-xl border border-[#111C28]/10 bg-white p-3 flex flex-col justify-between gap-2 hover:border-[#111C28]/25 transition-colors"
                >
                  <div className="relative aspect-square w-full bg-[#F2F4F7] rounded-lg overflow-hidden p-2">
                    {pct > 0 && (
                      <span className="absolute top-1.5 left-1.5 z-10 px-2 py-0.5 rounded-full bg-[#D95D39] text-white text-[10px] font-semibold tabular-nums">
                        {pct}% OFF
                      </span>
                    )}
                    <Image
                      src={item.images[0]}
                      unoptimized={/^https?:\/\//i.test(item.images[0])}
                      alt={`${item.brand} ${item.name}`}
                      fill
                      sizes="(max-width: 1024px) 28vw, 180px"
                      className="object-contain object-center p-2 transition-transform duration-300 group-hover:scale-[1.05]"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-[#111C28] truncate">
                      {item.name}
                    </p>
                    <p className="text-[12px] font-bold text-[#162332] tabular-nums">
                      {formatINR(priceInr)}
                    </p>
                  </div>
                </TransitionLink>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Catalogue Controls + Grid */}
      {pool.length > 0 ? (
        <section id="offers-catalogue" className="scroll-mt-[96px] space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#111C28]/10">
            {/* Dynamic Category Navigation derived from discounted products */}
            <nav
              aria-label="Filter offers by category"
              className="flex flex-wrap items-center gap-2"
            >
              {categories.map((cat) => {
                const isSelected = effectiveCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[38px] px-4 py-1.5 rounded-full border text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#162332] text-white border-[#162332] font-semibold"
                        : "bg-white text-[#111C28] border-[#111C28]/18 hover:border-[#111C28]"
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        isSelected ? "text-white/80" : "text-[#64748B]"
                      }`}
                    >
                      ({cat.count})
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Product Count beside Sort Controls */}
            <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
              <span className="text-[13px] font-medium text-[#475569] tabular-nums">
                {displayedProducts.length}{" "}
                {displayedProducts.length === 1 ? "offer" : "offers"}
              </span>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="offers-sort"
                  className="text-[13px] font-medium text-[#475569] hidden sm:inline"
                >
                  Sort by:
                </label>
                <select
                  id="offers-sort"
                  aria-label="Sort special offers"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortOption)}
                  className="border border-[#111C28]/25 rounded-full px-4 py-2 text-[13px] font-medium text-[#111C28] bg-white cursor-pointer"
                >
                  <option value="discount_desc">Biggest Discount</option>
                  <option value="featured">Featured</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="newest">Newest Arrivals</option>
                  {facets.hasRatings && (
                    <option value="rating_desc">Highest Rated</option>
                  )}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 min-[375px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
            {displayedProducts.map((product) => (
                <OfferCard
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
        </section>
      ) : (
        <section className="border border-[#111C28]/12 rounded-2xl p-12 sm:p-16 text-center flex flex-col items-center gap-4 bg-[#F7F8FA]">
          <h2 className="text-[22px] font-bold tracking-[-0.02em] text-[#111C28]">
            No offers available
          </h2>
          <p className="text-[14px] text-[#475569] max-w-lg leading-relaxed">
            There are currently no discounted items in the catalogue. Explore our
            full equipment lineup below.
          </p>
          <TransitionLink
            href="/collections/racquets"
            className="min-h-[44px] px-6 rounded-full bg-[#162332] text-white hover:bg-[#111C28] text-[13px] font-semibold inline-flex items-center transition-colors mt-1"
          >
            Browse all products
          </TransitionLink>
        </section>
      )}

      <QuickViewDrawer
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
