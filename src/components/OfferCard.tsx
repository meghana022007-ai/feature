"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import {
  ArrowRight,
  Check,
  Eye,
  GitCompareArrows,
  Heart,
  ShoppingBag,
  Star,
} from "lucide-react";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";
import { PRODUCTS, formatINR, type Product } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import {
  mapFilterableToQuickViewProduct,
  type FilterableProduct,
} from "@/lib/collectionFilter";

export interface OfferCardProps {
  product: FilterableProduct;
  isWishlisted: boolean;
  isCompared?: boolean;
  onToggleWishlist: (slug: string) => void;
  onToggleCompare?: (slug: string) => void;
  onQuickView?: (product: Product, slug: string) => void;
}

export function OfferCard({
  product,
  isWishlisted,
  isCompared = false,
  onToggleWishlist,
  onToggleCompare,
  onQuickView,
}: OfferCardProps) {
  const { addToBag } = useMotionContext();
  const [added, setAdded] = useState(false);

  const fallback = useMemo(
    () => PRODUCTS.find((p) => p.slug === product.slug),
    [product.slug]
  );

  const initialVariantId = useMemo(
    () =>
      (product.variants.find((v) => v.inStock) ?? product.variants[0])?.id ?? "",
    [product.variants]
  );

  const [selectedVariantId, setSelectedVariantId] = useState(initialVariantId);

  const selectedVariant = useMemo(
    () =>
      product.variants.find((v) => v.id === selectedVariantId) ??
      product.variants.find((v) => v.inStock) ??
      product.variants[0],
    [product.variants, selectedVariantId]
  );

  const hasMultipleVariants = product.variants.length > 1;
  const imageSrc = product.images[0] || fallback?.front || "";

  const priceInr = Math.round(
    (selectedVariant?.pricePaise ?? product.pricePaise) / 100
  );
  const compareInr =
    product.compareAtPricePaise &&
    product.compareAtPricePaise >
      (selectedVariant?.pricePaise ?? product.pricePaise)
      ? (product.compareAtPricePaise / 100)
      : null;
  const discount = compareInr
    ? Math.round(((compareInr - priceInr) / compareInr) * 100)
    : 0;
  const savings = compareInr ? compareInr - priceInr : 0;

  const isAvailable =
    product.inStock && (selectedVariant ? selectedVariant.inStock : true);

  const hasRealRating =
    (product.ratingCount ?? 0) > 0 && product.ratingAverage != null;

  const handleQuickAdd = () => {
    if (!isAvailable) return;
    addToBag({
      slug: product.slug,
      variantId: selectedVariant?.id,
      sku: selectedVariant?.sku,
      category: fallback?.category ?? product.category,
      name: product.name,
      brand: product.brand,
      price: priceInr,
      racketPrice: priceInr,
      image: imageSrc,
      size: selectedVariant?.sizeLabel || "Standard",
      colour: selectedVariant?.colourName || "Standard",
      quantity: 1,
    });
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1400);
  };

  return (
    <article className="group relative flex flex-col rounded-2xl border border-[#111C28]/[0.1] bg-white text-[#111C28] hover:border-[#111C28]/[0.24] hover:shadow-[0_12px_28px_rgba(17,28,40,0.07)] transition-all duration-200 overflow-hidden h-full">
      {/* Product Image Stage (preserved aspect-square + coral discount accent) */}
      <div className="relative aspect-square w-full bg-[#F2F4F7] border-b border-[#111C28]/[0.06] overflow-hidden">
        {discount > 0 && (
          <span className="absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-full bg-[#D95D39] text-white text-[10.5px] font-semibold tracking-[0.02em] tabular-nums leading-none pointer-events-none">
            {discount}% OFF
          </span>
        )}

        {/* Wishlist Toggle */}
        <button
          type="button"
          onClick={() => onToggleWishlist(product.slug)}
          aria-label={
            isWishlisted
              ? `Remove ${product.name} from wishlist`
              : `Save ${product.name} to wishlist`
          }
          aria-pressed={isWishlisted}
          className={`absolute top-2.5 right-2.5 z-10 w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
            isWishlisted
              ? "bg-[#111C28] text-white border-[#111C28]"
              : "bg-white/95 border-[#111C28]/12 text-[#111C28]/75 hover:border-[#111C28] hover:text-[#111C28]"
          }`}
        >
          <Heart size={15} fill={isWishlisted ? "currentColor" : "none"} />
        </button>

        {/* Product Image / Vector Fallback */}
        <TransitionLink
          href={`/products/${product.slug}`}
          aria-label={`View ${product.brand} ${product.name}`}
          className="block w-full h-full p-3 sm:p-3.5"
        >
          <div className="relative w-full h-full flex items-center justify-center">
            {imageSrc ? (
              <Image
                src={imageSrc}
                unoptimized={/^https?:\/\//i.test(imageSrc)}
                alt={`${product.brand} ${product.name}`}
                fill
                sizes="(max-width: 374px) 92vw, (max-width: 1023px) 46vw, (max-width: 1279px) 30vw, 280px"
                loading="lazy"
                quality={85}
                draggable={false}
                className="object-contain object-center transition-transform duration-300 ease-out group-hover:scale-[1.05]"
              />
            ) : fallback ? (
              <AccessoryArtwork
                product={fallback}
                alt={`${product.brand} ${product.name}`}
                className="w-full h-full max-h-[78%] max-w-[78%] text-[#111C28]/80 transition-transform duration-300 ease-out group-hover:scale-[1.05]"
              />
            ) : (
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#475569]">
                {product.brand}
              </span>
            )}
          </div>
        </TransitionLink>

        {/* Compare & Quick View Micro-Actions */}
        {onToggleCompare && (
          <button
            type="button"
            onClick={() => onToggleCompare(product.slug)}
            title={
              isCompared
                ? `Remove ${product.name} from compare`
                : `Compare ${product.name}`
            }
            aria-label={
              isCompared
                ? `Remove ${product.name} from compare`
                : `Compare ${product.name}`
            }
            aria-pressed={isCompared}
            className={`absolute bottom-2.5 left-2.5 z-10 h-8 md:h-7 lg:h-8 xl:h-7 w-8 md:w-auto lg:w-8 xl:w-auto md:px-2.5 lg:px-0 xl:px-2.5 rounded-full border inline-flex items-center justify-center gap-1 shadow-[0_1px_2px_rgba(17,28,40,0.04)] transition-colors cursor-pointer ${
              isCompared
                ? "bg-[#162332] text-white border-[#162332]"
                : "bg-white/95 border-[#111C28]/12 text-[#111C28]/80 hover:border-[#111C28] hover:text-[#111C28]"
            }`}
          >
            {isCompared ? <Check size={12} /> : <GitCompareArrows size={13} />}
            <span className="hidden md:inline lg:hidden xl:inline text-[10.5px] font-semibold leading-none whitespace-nowrap">
              {isCompared ? "Added to compare" : "Compare"}
            </span>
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
            title={`Quick view ${product.name}`}
            aria-label={`Quick view ${product.name}`}
            className="absolute bottom-2.5 right-2.5 z-10 h-8 md:h-7 lg:h-8 xl:h-7 w-8 md:w-auto lg:w-8 xl:w-auto md:px-2.5 lg:px-0 xl:px-2.5 rounded-full border border-[#111C28]/12 bg-white/95 text-[#111C28]/80 hover:border-[#111C28] hover:text-[#111C28] inline-flex items-center justify-center gap-1 shadow-[0_1px_2px_rgba(17,28,40,0.04)] transition-colors cursor-pointer"
          >
            <Eye size={13} />
            <span className="hidden md:inline lg:hidden xl:inline text-[10.5px] font-semibold leading-none">
              Quick view
            </span>
          </button>
        )}
      </div>

      {/* Content Body */}
      <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
        <div className="space-y-1.5">
          {/* Brand & Series + Stock Status */}
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] sm:text-[11px] font-medium tracking-[0.01em] text-[#475569] truncate">
              {[product.brand, product.series].filter(Boolean).join(" · ")}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-medium shrink-0 ${
                isAvailable ? "text-emerald-700" : "text-[#64748B]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isAvailable ? "bg-emerald-600" : "bg-[#94A3B8]"
                }`}
                aria-hidden="true"
              />
              {isAvailable ? "In stock" : "Out of stock"}
            </span>
          </div>

          {/* Product Name */}
          <TransitionLink href={`/products/${product.slug}`} className="block">
            <h3
              className="text-[15px] sm:text-[16px] font-semibold leading-[1.26] tracking-[-0.015em] text-[#111C28] group-hover:underline decoration-[#111C28]/35 underline-offset-4 line-clamp-2 min-h-[2.45em]"
              style={{
                fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
              }}
            >
              {product.name}
            </h3>
          </TransitionLink>

          {/* Compact Variant Selector */}
          {hasMultipleVariants && (
            <div className="pt-0.5">
              <label
                htmlFor={`offer-variant-${product.slug}`}
                className="sr-only"
              >
                Select option for {product.name}
              </label>
              <select
                id={`offer-variant-${product.slug}`}
                value={selectedVariant?.id ?? ""}
                onChange={(e) => setSelectedVariantId(e.target.value)}
                className="w-full h-8 rounded-lg border border-[#111C28]/14 bg-[#F7F8FA] px-2.5 text-[11.5px] font-medium text-[#111C28] focus:outline-none focus:border-[#162332] cursor-pointer"
              >
                {product.variants.map((v) => (
                  <option key={v.id} value={v.id} disabled={!v.inStock}>
                    {v.title}
                    {!v.inStock ? " (Out of stock)" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Pricing & Actions */}
        <div className="space-y-2 pt-1.5 border-t border-[#111C28]/[0.08] mt-auto">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-[18px] sm:text-[19px] font-bold tracking-[-0.02em] text-[#111C28] tabular-nums leading-none">
                {formatINR(priceInr)}
              </span>
              {compareInr && (
                <span className="text-[12px] font-medium text-[#64748B] line-through tabular-nums leading-none">
                  {formatINR(compareInr)}
                </span>
              )}
            </div>

            {hasRealRating && (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#111C28]/80 shrink-0 tabular-nums">
                <Star size={11} fill="currentColor" />
                <span>{product.ratingAverage?.toFixed(1)}</span>
              </span>
            )}
          </div>

          {savings > 0 && (
            <p className="text-[11px] font-semibold text-[#D95D39] tabular-nums">
              Save {formatINR(savings)}
            </p>
          )}

          <div className="flex flex-col gap-1">
            <button
              type="button"
              disabled={!isAvailable}
              onClick={handleQuickAdd}
              className={`w-full h-11 lg:h-[42px] px-4 rounded-xl text-[13px] font-semibold tracking-[0.01em] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                added
                  ? "bg-emerald-700 text-white"
                  : isAvailable
                  ? "bg-[#162332] text-white hover:bg-[#0B131C]"
                  : "bg-[#E2E8F0] text-[#475569]"
              }`}
            >
              {added ? (
                <>
                  <Check size={14} strokeWidth={2.2} />
                  <span>Added to bag</span>
                </>
              ) : isAvailable ? (
                <>
                  <ShoppingBag size={14} strokeWidth={1.9} />
                  <span>Add to bag</span>
                </>
              ) : (
                <span>Out of stock</span>
              )}
            </button>

            <TransitionLink
              href={`/products/${product.slug}`}
              className="h-7 w-full rounded-lg inline-flex items-center justify-center gap-1.5 text-[12px] font-medium text-[#111C28]/75 hover:text-[#111C28] hover:bg-[#F3F5F8] transition-colors"
            >
              <span>View details</span>
              <ArrowRight size={13} strokeWidth={1.9} />
            </TransitionLink>
          </div>
        </div>
      </div>
    </article>
  );
}
