"use client";

import React, { useState } from "react";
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
import { PRODUCTS, Product, formatINR } from "@/data/products";
import {
  FilterableProduct,
  mapFilterableToQuickViewProduct,
} from "@/lib/collectionFilter";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";

interface CollectionProductCardProps {
  product: FilterableProduct;
  isWishlisted: boolean;
  isCompared?: boolean;
  onToggleWishlist: (slug: string) => void;
  onToggleCompare?: (slug: string) => void;
  onQuickView?: (product: Product, slug: string) => void;
  uniformImageAspect?: boolean;
}

interface CategoryVisualConfig {
  stageAspectClass: string;
  stagePaddingClass: string;
  noun: string;
}

const CATEGORY_VISUAL_CONFIG: Record<string, CategoryVisualConfig> = {
  racquets: {
    stageAspectClass: "aspect-square",
    stagePaddingClass: "p-3 sm:p-4",
    noun: "Badminton Racket",
  },
  shoes: {
    stageAspectClass: "aspect-[5/4]",
    stagePaddingClass: "px-3 pt-11 pb-11 sm:px-4 sm:pt-12 sm:pb-11",
    noun: "Badminton Court Shoes",
  },
  bags: {
    stageAspectClass: "aspect-[5/4]",
    stagePaddingClass: "px-3 pt-11 pb-11 sm:px-4 sm:pt-12 sm:pb-11",
    noun: "Badminton Kit Bag",
  },
  apparel: {
    stageAspectClass: "aspect-square",
    stagePaddingClass: "px-3 pt-11 pb-11 sm:px-4 sm:pt-12 sm:pb-11",
    noun: "Badminton Apparel",
  },
  accessories: {
    stageAspectClass: "aspect-square",
    stagePaddingClass: "px-3 pt-11 pb-11 sm:px-4 sm:pt-12 sm:pb-11",
    noun: "Badminton Accessory",
  },
};

const DEFAULT_VISUAL_CONFIG: CategoryVisualConfig = {
  stageAspectClass: "aspect-square",
  stagePaddingClass: "px-3 pt-11 pb-11 sm:px-4 sm:pt-12 sm:pb-11",
  noun: "Badminton Equipment",
};

function formatSpecDisplayLabel(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (key === "head heavy") return "Head-heavy";
  if (key === "head light") return "Head-light";
  if (key === "even balance") return "Even balance";
  if (key === "extra stiff") return "Extra stiff";
  return raw;
}

function pushUniqueChip(target: string[], raw: string | undefined | null) {
  const clean = raw?.trim();
  if (!clean) return;
  if (!target.some((v) => v.toLowerCase() === clean.toLowerCase())) {
    target.push(formatSpecDisplayLabel(clean));
  }
}

/**
 * Derive up to 3 genuine specification chips from verified product attributes.
 * Unavailable attributes (e.g. gender or court surface when absent) are omitted.
 */
function getCategorySpecChips(product: FilterableProduct): string[] {
  const chips: string[] = [];
  const cat = product.category.toLowerCase();

  if (cat === "racquets") {
    pushUniqueChip(chips, product.specs.weight);
    pushUniqueChip(chips, product.specs.balance);
    pushUniqueChip(chips, product.specs.flex);
    return chips.slice(0, 3);
  }

  if (cat === "shoes") {
    // Verified shoe chassis / cushioning, lateral sole build, and weight
    pushUniqueChip(chips, product.specs.balance);
    pushUniqueChip(chips, product.specs.flex);
    pushUniqueChip(chips, product.specs.weight);
    return chips.slice(0, 3);
  }

  if (cat === "bags") {
    const capacities = Array.from(
      new Set(product.variants.map((v) => v.sizeLabel).filter(Boolean))
    );
    pushUniqueChip(chips, capacities[0]);
    pushUniqueChip(chips, product.specs.balance);
    pushUniqueChip(chips, product.series || product.specs.flex);
    return chips.slice(0, 3);
  }

  if (cat === "apparel") {
    // Verified cooling/support, stretch/construction, and fabric weight
    pushUniqueChip(chips, product.specs.balance);
    pushUniqueChip(chips, product.specs.flex);
    pushUniqueChip(chips, product.specs.weight);
    return chips.slice(0, 3);
  }

  if (cat === "accessories") {
    const group = product.specs.accessoryGroup;
    if (group === "Shuttles") {
      const firstColour = product.variants[0]?.colourName || "";
      const material = firstColour.includes("/")
        ? firstColour.split("/")[0].trim()
        : product.specs.flex;
      const speeds = Array.from(
        new Set(product.variants.map((v) => v.sizeLabel).filter(Boolean))
      );
      const speedLabel =
        speeds.length > 1
          ? `Speed ${speeds.map((s) => s.replace(/^Speed\s*/i, "")).join(" / ")}`
          : speeds[0];
      pushUniqueChip(chips, material);
      pushUniqueChip(chips, speedLabel);
      pushUniqueChip(chips, product.specs.weight);
      return chips.slice(0, 3);
    }

    pushUniqueChip(chips, group);
    pushUniqueChip(chips, product.specs.balance);
    pushUniqueChip(chips, product.specs.weight);
    return chips.slice(0, 3);
  }

  pushUniqueChip(chips, product.specs.weight);
  pushUniqueChip(chips, product.specs.balance);
  pushUniqueChip(chips, product.specs.flex);
  return chips.slice(0, 3);
}

export function CollectionProductCard({
  product,
  isWishlisted,
  isCompared = false,
  onToggleWishlist,
  onToggleCompare,
  onQuickView,
  uniformImageAspect = false,
}: CollectionProductCardProps) {
  const { addToBag } = useMotionContext();
  const [added, setAdded] = useState(false);

  const fallback = PRODUCTS.find((p) => p.slug === product.slug);
  const imageSrc = product.images[0] || fallback?.front || "";
  const visual =
    CATEGORY_VISUAL_CONFIG[product.category.toLowerCase()] ??
    DEFAULT_VISUAL_CONFIG;

  // Override aspect ratio for search results (uniform aspect-square)
  const displayAspect = uniformImageAspect ? "aspect-square" : visual.stageAspectClass;
  const displayPadding = uniformImageAspect ? "px-3 pt-11 pb-11 sm:px-4 sm:pt-12 sm:pb-11" : visual.stagePaddingClass;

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

  const defaultVariant =
    product.variants.find((v) => v.inStock) ?? product.variants[0];
  const isAvailable =
    product.inStock && (defaultVariant ? defaultVariant.inStock : true);
  const isDraftPreview = product.badges.includes("PREVIEW · DRAFT");
  const isShowcaseOnly = product.badges.includes("IN-STORE ONLY");
  const isNonPurchasable = isDraftPreview || isShowcaseOnly;
  const previewPhysicalTotal = isDraftPreview
    ? product.variants.reduce((s, v) => s + (v.previewPhysicalStock ?? 0), 0)
    : null;

  const specChips = getCategorySpecChips(product);

  const displayTitle = product.name.toLowerCase().startsWith(product.brand.toLowerCase())
    ? product.name
    : `${product.brand} ${product.name}`;
  const altText = [
    displayTitle,
    visual.noun,
    specChips.length > 0 ? `(${specChips.join(", ")})` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const handleQuickAdd = () => {
    if (!isAvailable) return;
    addToBag({
      slug: product.slug,
      variantId: defaultVariant?.id,
      sku: defaultVariant?.sku,
      category: fallback?.category ?? product.category,
      name: product.name,
      brand: product.brand,
      price: priceInr,
      racketPrice: priceInr,
      image: imageSrc,
      size: defaultVariant?.sizeLabel || "Standard",
      colour: defaultVariant?.colourName || "Standard",
      quantity: 1,
    });
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1400);
  };

  return (
    <article
      data-product-slug={product.slug}
      className="group h-full rounded-2xl border border-[#111C28]/[0.1] bg-white text-[#111C28] hover:border-[#111C28]/[0.24] hover:shadow-[0_12px_28px_rgba(17,28,40,0.07)] transition-all duration-200 flex flex-col overflow-hidden"
    >
      {/* 1. Product Image Stage (Pure white studio stage when photo exists, soft tint for placeholders) */}
      <div
        className={`relative ${displayAspect} w-full ${
          imageSrc ? "bg-white" : "bg-[#F5F6F8]"
        } border-b border-[#111C28]/[0.06] overflow-hidden`}
      >
        {/* Verified Discount Badge (Upper-Left) */}
        {discountPct && discountPct > 0 && (
          <span className="absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-full bg-[#111C28] text-white text-[10.5px] font-semibold tracking-[0.02em] tabular-nums leading-none">
            {discountPct}% OFF
          </span>
        )}

        {/* Top-Right Controls: Wishlist (+ Quick View for rackets so bottom-right stays 100% clear for the handle) */}
        <div className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 z-10 flex items-center gap-1 sm:gap-1.5">
          {product.category.toLowerCase() === "racquets" && onQuickView && (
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
              className="w-7 h-7 sm:w-9 sm:h-9 rounded-full border border-[#111C28]/12 bg-white/95 text-[#111C28]/75 hover:border-[#111C28] hover:text-[#111C28] flex items-center justify-center transition-colors"
            >
              <Eye size={13} className="sm:w-[15px] sm:h-[15px]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleWishlist(product.slug)}
            aria-label={
              isWishlisted
                ? `Remove ${product.name} from wishlist`
                : `Save ${product.name} to wishlist`
            }
            aria-pressed={isWishlisted}
            className={`w-7 h-7 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center transition-colors ${
              isWishlisted
                ? "bg-[#111C28] text-white border-[#111C28]"
                : "bg-white/95 border-[#111C28]/12 text-[#111C28]/75 hover:border-[#111C28] hover:text-[#111C28]"
            }`}
          >
            <Heart
              size={13}
              className="sm:w-[15px] sm:h-[15px]"
              fill={isWishlisted ? "currentColor" : "none"}
            />
          </button>
        </div>

        {/* Centered Product Image or Verified Vector Artwork */}
        <TransitionLink
          href={`/products/${product.slug}`}
          aria-label={`View ${displayTitle}`}
          className={`block w-full h-full ${displayPadding}`}
        >
          <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
            {imageSrc ? (
              <div className="relative w-full h-full transition-transform duration-300 ease-out group-hover:scale-[1.05]">
                <Image
                  src={imageSrc}
                  alt={altText}
                  fill
                  unoptimized={/^https?:\/\//i.test(imageSrc)}
                  sizes="(max-width: 374px) 92vw, (max-width: 1023px) 46vw, (max-width: 1279px) 30vw, 280px"
                  loading="lazy"
                  quality={85}
                  draggable={false}
                  style={
                    product.devImageTransform
                      ? {
                          transform: `${
                            product.devImageTransform.rotateDeg
                              ? `rotate(${product.devImageTransform.rotateDeg}deg) `
                              : ""
                          }scale(${product.devImageTransform.scale ?? 1})`,
                          ...(product.devImageTransform.whiteLift
                            ? { filter: "brightness(1.06) contrast(1.05)" }
                            : {}),
                        }
                      : undefined
                  }
                  className="object-contain object-center"
                />
              </div>
            ) : fallback ? (
              <AccessoryArtwork
                product={fallback}
                alt={altText}
                className="w-full h-full max-h-[78%] max-w-[78%] text-[#111C28]/80 transition-transform duration-300 ease-out group-hover:scale-[1.05]"
              />
            ) : (
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#475569]">
                {product.brand}
              </span>
            )}
          </div>
        </TransitionLink>

        {/* Always-Visible Compare & Quick View Micro-Actions */}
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
            className={`absolute bottom-2.5 left-2.5 z-10 h-8 md:h-7 lg:h-8 xl:h-7 w-8 md:w-auto lg:w-8 xl:w-auto md:px-2.5 lg:px-0 xl:px-2.5 rounded-full border inline-flex items-center justify-center gap-1 shadow-[0_1px_2px_rgba(17,28,40,0.04)] transition-colors ${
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

        {product.category.toLowerCase() !== "racquets" && onQuickView && (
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
            className="absolute bottom-2.5 right-2.5 z-10 h-8 md:h-7 lg:h-8 xl:h-7 w-8 md:w-auto lg:w-8 xl:w-auto md:px-2.5 lg:px-0 xl:px-2.5 rounded-full border border-[#111C28]/12 bg-white/95 text-[#111C28]/80 hover:border-[#111C28] hover:text-[#111C28] inline-flex items-center justify-center gap-1 shadow-[0_1px_2px_rgba(17,28,40,0.04)] transition-colors"
          >
            <Eye size={13} />
            <span className="hidden md:inline lg:hidden xl:inline text-[10.5px] font-semibold leading-none">
              Quick view
            </span>
          </button>
        )}
      </div>

      {/* Content Body (tightened spacing for crisp height balance) */}
      <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
        <div className="space-y-1.5">
          {/* 2. Brand & Series + Verified Stock Status */}
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] sm:text-[11px] font-medium tracking-[0.01em] text-[#475569] truncate">
              {[product.brand, product.series].filter(Boolean).join(" · ")}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-medium shrink-0 ${
                isNonPurchasable
                  ? "text-amber-700"
                  : isAvailable
                  ? "text-emerald-700"
                  : "text-[#64748B]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isNonPurchasable
                    ? "bg-amber-500"
                    : isAvailable
                    ? "bg-emerald-600"
                    : "bg-[#94A3B8]"
                }`}
                aria-hidden="true"
              />
              {isShowcaseOnly
                ? "In-store only"
                : isDraftPreview
                ? previewPhysicalTotal === 0 || previewPhysicalTotal === null
                  ? "Out of stock"
                  : previewPhysicalTotal === 1
                  ? "Only 1 left"
                  : previewPhysicalTotal === 2
                  ? "Only 2 left"
                  : `Stock: ${previewPhysicalTotal} units`
                : isAvailable && product.totalAvailable > 0
                ? product.totalAvailable === 1
                  ? "Only 1 left"
                  : product.totalAvailable === 2
                  ? "Only 2 left"
                  : `Stock: ${product.totalAvailable} units`
                : isAvailable
                ? "In stock"
                : "Out of stock"}
            </span>
          </div>

          {/* 3. Product Name */}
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

          {/* 4. Compact Technical Specification Chips (max 3 genuine specs) */}
          {specChips.length > 0 && (
            <div className="flex flex-wrap items-start content-start gap-1.5">
              {specChips.map((chip) => (
                <span
                  key={chip}
                  className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F3F5F8] border border-[#111C28]/[0.07] text-[10.5px] sm:text-[11px] font-medium text-[#111C28]/80 whitespace-nowrap leading-[1.35]"
                >
                  {chip}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Bottom Group: 5. Price & MRP + 6. Primary Add to Bag + 7. View Specifications */}
        <div className="space-y-2 pt-1.5 border-t border-[#111C28]/[0.08] mt-auto">
          {/* 5. Selling Price & Original MRP */}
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

          {/* 6. Primary Full-Width Add to Bag CTA + 7. Secondary View Details */}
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
              ) : isShowcaseOnly ? (
                <span>In-store only</span>
              ) : isDraftPreview ? (
                <span>Preview only</span>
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
