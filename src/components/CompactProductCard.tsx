"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Check, Eye, GitCompareArrows, Heart, Plus, Star } from "lucide-react";
import { PRODUCTS, Product, formatINR } from "@/data/products";
import {
  FilterableProduct,
  mapFilterableToQuickViewProduct,
} from "@/lib/collectionFilter";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";

interface CompactProductCardProps {
  product: FilterableProduct;
  isWishlisted: boolean;
  isCompared?: boolean;
  onToggleWishlist: (slug: string) => void;
  onToggleCompare?: (slug: string) => void;
  onQuickView?: (product: Product, slug: string) => void;
}

export function CompactProductCard({
  product,
  isWishlisted,
  isCompared = false,
  onToggleWishlist,
  onToggleCompare,
  onQuickView,
}: CompactProductCardProps) {
  const { addToBag } = useMotionContext();
  const [added, setAdded] = useState(false);

  const fallback = PRODUCTS.find((p) => p.slug === product.slug);
  const priceInr = (product.pricePaise / 100);
  const compareInr =
    product.compareAtPricePaise &&
    product.compareAtPricePaise > product.pricePaise
      ? (product.compareAtPricePaise / 100)
      : null;
  const discountPct = compareInr
    ? Math.round(((compareInr - priceInr) / compareInr) * 100)
    : null;

  const hasRealRating =
    (product.ratingCount ?? 0) > 0 && product.ratingAverage != null;

  const compactSpecLine = [
    product.specs.weight,
    product.specs.balance,
    product.category === "racquets" ? product.specs.flex : product.specs.level,
  ]
    .filter(Boolean)
    .slice(0, 2)
    .join(" · ");

  const defaultVariant =
    product.variants.find((v) => v.inStock) ?? product.variants[0];

  const handleQuickAdd = () => {
    if (!product.inStock) return;
    addToBag({
      slug: product.slug,
      sku: defaultVariant?.sku,
      name: product.name,
      brand: product.brand,
      price: priceInr,
      image: product.images[0] || fallback?.front || "",
      size: defaultVariant?.sizeLabel || "Standard",
      colour: defaultVariant?.colourName || "Standard",
      quantity: 1,
    });
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1400);
  };

  return (
    <article className="group rounded-xl border border-black/10 bg-white text-black hover:border-black/28 hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] transition-all duration-200 flex flex-col overflow-hidden">
      {/* Compact Image Container (~155-175px desktop stage) */}
      <div className="relative h-[155px] sm:h-[175px] bg-[#F5F6F8] overflow-hidden flex items-center justify-center p-3">
        {/* Verified Discount Badge Top-Left */}
        {discountPct && discountPct > 0 && (
          <span className="absolute top-2.5 left-2.5 z-10 px-2 py-0.5 rounded-full bg-black text-white text-[10px] font-semibold tracking-wide tabular-nums">
            -{discountPct}%
          </span>
        )}

        {/* Wishlist Icon Top-Right */}
        <button
          type="button"
          onClick={() => onToggleWishlist(product.slug)}
          aria-label={
            isWishlisted
              ? `Remove ${product.name} from wishlist`
              : `Save ${product.name} to wishlist`
          }
          aria-pressed={isWishlisted}
          className={`absolute top-2.5 right-2.5 z-10 w-7 h-7 rounded-full border flex items-center justify-center transition-colors ${
            isWishlisted
              ? "bg-black text-white border-black"
              : "bg-white/95 border-black/12 text-black/70 hover:border-black hover:text-black"
          }`}
        >
          <Heart size={13} fill={isWishlisted ? "currentColor" : "none"} />
        </button>

        {/* Product Photo Link */}
        <TransitionLink
          href={`/products/${product.slug}`}
          className="w-full h-full flex items-center justify-center"
        >
          {fallback ? (
            <AccessoryArtwork
              product={fallback}
              className="max-h-[86%] max-w-[84%] transition-transform duration-300 group-hover:scale-[1.05]"
            />
          ) : product.images[0] ? (
            <Image
              src={product.images[0]}
              alt={`${product.brand} ${product.name} (${product.specs.weight}, ${product.specs.balance})`}
              width={360}
              height={360}
              unoptimized={/^https?:\/\//i.test(product.images[0])}
              sizes="(max-width: 640px) 44vw, 220px"
              loading="lazy"
              quality={80}
              className="max-h-[86%] max-w-[84%] w-auto h-auto object-contain transition-transform duration-300 group-hover:scale-[1.05]"
            />
          ) : (
            <span className="text-[11px] font-semibold uppercase tracking-widest text-black/45">
              {product.brand}
            </span>
          )}
        </TransitionLink>

        {/* Quick View & Compare Micro-Actions */}
        <div className="absolute bottom-2 right-2 z-10 flex items-center gap-1 opacity-90 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200">
          {onToggleCompare && (
            <button
              type="button"
              onClick={() => onToggleCompare(product.slug)}
              aria-label={
                isCompared
                  ? `Remove ${product.name} from compare`
                  : `Compare ${product.name}`
              }
              aria-pressed={isCompared}
              className={`w-7 h-7 rounded-full border flex items-center justify-center shadow-sm transition-colors ${
                isCompared
                  ? "bg-black text-white border-black"
                  : "bg-white/95 border-black/12 text-black/75 hover:border-black hover:text-black"
              }`}
            >
              <GitCompareArrows size={12} />
            </button>
          )}

          {onQuickView && (
            <button
              type="button"
              onClick={() =>
                onQuickView(
                  fallback ?? mapFilterableToQuickViewProduct(product),
                  product.slug
                )
              }
              aria-label={`Quick view ${product.name}`}
              className="w-7 h-7 rounded-full border border-black/12 bg-white/95 text-black/75 hover:border-black hover:text-black flex items-center justify-center shadow-sm transition-colors"
            >
              <Eye size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Compact Info Body */}
      <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
        <div className="space-y-1">
          {/* Brand + Stock Status */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-black/50 truncate">
              {[product.brand, product.series].filter(Boolean).join(" · ")}
            </span>
            <span
              className={`text-[10px] font-medium shrink-0 ${
                product.inStock ? "text-emerald-700" : "text-black/40"
              }`}
            >
              {product.inStock ? "In Stock" : "Sold Out"}
            </span>
          </div>

          {/* Product Name (14-15px compact, 2 lines max) */}
          <TransitionLink
            href={`/products/${product.slug}`}
            className="block"
          >
            <h3 className="text-[14px] sm:text-[15px] font-semibold leading-[1.3] text-black group-hover:underline decoration-black/30 underline-offset-2 line-clamp-2 min-h-[2.6em]">
              {product.name}
            </h3>
          </TransitionLink>

          {/* Subtle Real Spec Detail */}
          <p className="text-[11px] text-black/55 truncate">
            {compactSpecLine}
          </p>

          {/* Concise Product Description */}
          {(product.description || fallback?.description) && (
            <p className="text-[11px] text-black/65 leading-[1.38] line-clamp-2 pt-0.5">
              {product.description || fallback?.description}
            </p>
          )}
        </div>

        <div className="space-y-2 pt-1">
          {/* Price + CompareAt + Real Rating (only if genuine reviews exist) */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-[14px] sm:text-[15px] font-bold text-black tabular-nums">
                {formatINR(priceInr)}
              </span>
              {compareInr && (
                <span className="text-[11px] text-black/45 line-through tabular-nums">
                  {formatINR(compareInr)}
                </span>
              )}
            </div>

            {hasRealRating && (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-black/80 shrink-0 tabular-nums">
                <Star size={11} fill="currentColor" />
                <span>{product.ratingAverage?.toFixed(1)}</span>
              </span>
            )}
          </div>

          {/* Slim Action Row: Quick Add to Bag + Details Link */}
          <div className="pt-2 border-t border-black/8 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={!product.inStock}
              onClick={handleQuickAdd}
              className="text-[11px] font-semibold text-black hover:opacity-70 disabled:text-black/35 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-opacity"
            >
              {added ? (
                <>
                  <Check size={12} className="text-emerald-700" />
                  <span className="text-emerald-700">Added</span>
                </>
              ) : product.inStock ? (
                <>
                  <Plus size={12} />
                  <span>Add to Bag</span>
                </>
              ) : (
                <span>Unavailable</span>
              )}
            </button>

            <TransitionLink
              href={`/products/${product.slug}`}
              className="text-[11px] font-medium text-black/55 hover:text-black transition-colors"
            >
              Specs →
            </TransitionLink>
          </div>
        </div>
      </div>
    </article>
  );
}
