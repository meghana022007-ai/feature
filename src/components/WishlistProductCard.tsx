"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import {
  ArrowRight,
  Bell,
  Check,
  GitCompareArrows,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { PRODUCTS, Product, formatINR } from "@/data/products";
import type { FilterableProduct, FilterableVariant } from "@/lib/collectionFilter";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";

export interface WishlistCollectionSummary {
  id: string;
  name: string;
}

export interface WishlistCardEntry {
  slug: string;
  product: Product | null;
  live: FilterableProduct | null;
  unavailable: boolean;
  collectionId: string | null;
  savedPricePaise: number | null;
  preferredColour: string | null;
  preferredSize: string | null;
  alertBackInStock: boolean;
  alertPriceDrop: boolean;
  createdAtMs: number;
}

interface WishlistProductCardProps {
  entry: WishlistCardEntry;
  collections: WishlistCollectionSummary[];
  showCollectionPicker: boolean;
  isSignedIn: boolean;
  isCompared: boolean;
  onSelectVariant: (slug: string, colour: string, size: string) => void;
  onAddToBag: (payload: {
    entry: WishlistCardEntry;
    colour: string;
    size: string;
    variant: FilterableVariant | null;
    unitPriceInr: number;
    image: string;
  }) => boolean;
  onRemove: (slug: string, name: string) => void;
  onToggleCompare: (slug: string) => void;
  onMoveCollection: (slug: string, collectionId: string) => void;
  onToggleAlert: (slug: string, field: "alertBackInStock" | "alertPriceDrop") => void;
}

const STAGE_STYLE_BY_CATEGORY: Record<
  string,
  { aspectClass: string; paddingClass: string }
> = {
  racquets: { aspectClass: "aspect-square", paddingClass: "p-3 sm:p-3.5" },
  shoes: { aspectClass: "aspect-square", paddingClass: "p-3 sm:p-3.5" },
  bags: { aspectClass: "aspect-square", paddingClass: "p-3 sm:p-3.5" },
  apparel: { aspectClass: "aspect-square", paddingClass: "p-3 sm:p-3.5" },
  accessories: { aspectClass: "aspect-square", paddingClass: "p-3 sm:p-3.5" },
};

function getVariantOptionHeading(product: Product): string {
  switch (product.category) {
    case "racquets":
      return "Weight & grip";
    case "shoes":
      return "UK shoe size";
    case "bags":
      return "Capacity";
    case "apparel":
      return "Size";
    default:
      if (product.specs.accessoryGroup === "Shuttles") return "Speed";
      return "Option";
  }
}

export function WishlistProductCard({
  entry,
  collections,
  showCollectionPicker,
  isSignedIn,
  isCompared,
  onSelectVariant,
  onAddToBag,
  onRemove,
  onToggleCompare,
  onMoveCollection,
  onToggleAlert,
}: WishlistProductCardProps) {
  const { product, live, unavailable, slug } = entry;
  const staticFallback = PRODUCTS.find((p) => p.slug === slug);

  const variants = useMemo(() => live?.variants ?? [], [live]);

  const initialDefaults = useMemo(() => {
    const firstValid =
      variants.find((v) => v.inStock && v.availableOnline > 0) ?? variants[0];
    const defaultColour =
      entry.preferredColour ??
      firstValid?.colourName ??
      product?.colours[0]?.name ??
      "Standard";
    const defaultSize =
      entry.preferredSize ??
      firstValid?.sizeLabel ??
      product?.sizes.find((s) => s.inStock)?.label ??
      product?.sizes[0]?.label ??
      "Standard";
    return { colour: defaultColour, size: defaultSize };
  }, [entry.preferredColour, entry.preferredSize, product, variants]);

  const [selectedColour, setSelectedColour] = useState(initialDefaults.colour);
  const [selectedSize, setSelectedSize] = useState(initialDefaults.size);
  const [addedFeedback, setAddedFeedback] = useState(false);

  // Sync if persisted selection updates externally (e.g. account collections fetch)
  const effectiveColour = selectedColour || initialDefaults.colour;
  const effectiveSize = selectedSize || initialDefaults.size;

  const colourOptions = useMemo(() => {
    if (product?.colours && product.colours.length > 0) {
      return product.colours;
    }
    const seen = new Map<string, string>();
    for (const v of variants) {
      if (!seen.has(v.colourName)) {
        seen.set(v.colourName, v.colourHex || "#111C28");
      }
    }
    return Array.from(seen.entries()).map(([name, hex]) => ({
      name,
      hex,
      front: undefined,
    }));
  }, [product, variants]);

  const sizeOptions = useMemo(() => {
    const baseSizes =
      product?.sizes && product.sizes.length > 0
        ? product.sizes.map((s) => ({ label: s.label, baseInStock: s.inStock }))
        : Array.from(new Set(variants.map((v) => v.sizeLabel))).map((l) => ({
            label: l,
            baseInStock: true,
          }));

    const hasColourVariants =
      variants.length > 0 &&
      variants.some((v) => v.colourName === effectiveColour);

    return baseSizes.map((s) => {
      const matched = variants.find(
        (v) => v.colourName === effectiveColour && v.sizeLabel === s.label
      );
      const existsInColour =
        variants.length === 0 || !hasColourVariants ? true : Boolean(matched);
      const inStock = existsInColour
        ? matched
          ? matched.inStock && matched.availableOnline > 0
          : s.baseInStock
        : false;
      return {
        label: s.label,
        existsInColour,
        inStock,
        matchedVariant: matched ?? null,
      };
    });
  }, [effectiveColour, product, variants]);

  const activeVariant = useMemo(() => {
    if (variants.length === 0) return null;
    return (
      variants.find(
        (v) => v.colourName === effectiveColour && v.sizeLabel === effectiveSize
      ) ??
      variants.find((v) => v.colourName === effectiveColour) ??
      null
    );
  }, [effectiveColour, effectiveSize, variants]);

  const selectedSizeState = sizeOptions.find((s) => s.label === effectiveSize);
  const variantInvalidForColour =
    sizeOptions.length > 0 &&
    Boolean(effectiveSize) &&
    selectedSizeState !== undefined &&
    !selectedSizeState.existsInColour;

  const isSelectionInStock =
    !unavailable &&
    Boolean(product) &&
    !variantInvalidForColour &&
    (selectedSizeState
      ? selectedSizeState.inStock
      : Boolean(live ? live.inStock && live.totalAvailable > 0 : product?.inStock));

  const isLowStock = Boolean(
    isSelectionInStock &&
      activeVariant &&
      typeof activeVariant.lowStockThreshold === "number" &&
      activeVariant.availableOnline > 0 &&
      activeVariant.availableOnline <= activeVariant.lowStockThreshold
  );

  // Dynamic pricing & verified discount / historical price drop detection
  const livePricePaise = activeVariant
    ? activeVariant.pricePaise
    : live
    ? live.pricePaise
    : product
    ? product.price * 100
    : 0;
  const priceInr = (livePricePaise / 100);

  const compareCandidatePaise =
    live?.compareAtPricePaise ??
    (product?.compareAtPrice ? product.compareAtPrice * 100 : null);
  const compareAtInr =
    compareCandidatePaise && compareCandidatePaise > livePricePaise
      ? (compareCandidatePaise / 100)
      : null;
  const discountPct = compareAtInr
    ? Math.round(((compareAtInr - priceInr) / compareAtInr) * 100)
    : null;

  const genuinePriceDropInr =
    entry.savedPricePaise !== null &&
    livePricePaise > 0 &&
    livePricePaise < entry.savedPricePaise
      ? Math.round((entry.savedPricePaise - livePricePaise) / 100)
      : null;

  // Dynamic colour-matched image URL
  const matchedColourAsset = product?.colours.find(
    (c) => c.name === effectiveColour
  )?.front;
  const imageSrc =
    matchedColourAsset ||
    live?.images[0] ||
    product?.front ||
    staticFallback?.front ||
    "";

  const stageStyle =
    STAGE_STYLE_BY_CATEGORY[product?.category ?? "accessories"] ??
    STAGE_STYLE_BY_CATEGORY.accessories;

  const similarHref = product
    ? product.category === "racquets" && product.specs.playStyle
      ? `/collections/racquets?playStyle=${encodeURIComponent(
          product.specs.playStyle
        )}`
      : product.category === "accessories" &&
        product.specs.accessoryGroup === "Shuttles"
      ? "/collections/accessories?group=Shuttles"
      : `/collections/${product.category}`
    : "/collections/racquets";

  const handleColourClick = (colourName: string) => {
    setSelectedColour(colourName);
    setAddedFeedback(false);
    // Do not silently assign an invalid size; keep customer choice or highlight availability clearly
    onSelectVariant(slug, colourName, effectiveSize);
  };

  const handleSizeClick = (sizeLabel: string) => {
    setSelectedSize(sizeLabel);
    setAddedFeedback(false);
    onSelectVariant(slug, effectiveColour, sizeLabel);
  };

  const handleBagClick = () => {
    if (addedFeedback || !isSelectionInStock || !product) return;
    const ok = onAddToBag({
      entry,
      colour: effectiveColour,
      size: effectiveSize,
      variant: activeVariant,
      unitPriceInr: priceInr,
      image: imageSrc,
    });
    if (ok) {
      setAddedFeedback(true);
      window.setTimeout(() => setAddedFeedback(false), 1600);
    }
  };

  // Unavailable / Deleted / Unpublished catalog entry state
  if (unavailable || !product) {
    return (
      <article className="h-full rounded-2xl border border-[#111C28]/12 bg-[#F7F8FA] text-[#111C28] flex flex-col justify-between p-4 space-y-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#94A3B8]"
                aria-hidden="true"
              />
              Currently unavailable
            </span>
            <button
              type="button"
              onClick={() => onRemove(slug, slug)}
              aria-label={`Remove ${slug} from wishlist`}
              className="w-8 h-8 rounded-full border border-[#111C28]/12 bg-white text-[#475569] hover:text-[#111C28] hover:border-[#111C28] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Trash2 size={14} />
            </button>
          </div>
          <div className="aspect-[5/4] rounded-xl bg-white/80 border border-[#111C28]/8 flex items-center justify-center p-4 text-center">
            <span className="text-[12px] text-[#64748B]">
              This product is no longer listed in the catalogue.
            </span>
          </div>
          <h3 className="text-[15px] font-semibold text-[#111C28] capitalize">
            {slug.replaceAll("-", " ")}
          </h3>
        </div>

        <div className="space-y-2 pt-2 border-t border-[#111C28]/10">
          <TransitionLink
            href="/search"
            className="w-full h-10 px-4 rounded-xl bg-[#162332] text-white hover:bg-[#0B131C] text-[12.5px] font-semibold inline-flex items-center justify-center transition-colors"
          >
            Browse similar gear
          </TransitionLink>
          <button
            type="button"
            onClick={() => onRemove(slug, slug)}
            className="w-full h-8 rounded-lg text-[12px] font-medium text-[#475569] hover:text-[#111C28] hover:bg-white transition-colors cursor-pointer"
          >
            Remove from wishlist
          </button>
        </div>
      </article>
    );
  }

  return (
    <article className="group h-full rounded-2xl border border-[#111C28]/[0.1] bg-white text-[#111C28] hover:border-[#111C28]/[0.24] hover:shadow-[0_12px_28px_rgba(17,28,40,0.07)] transition-all duration-200 flex flex-col overflow-hidden">
      {/* 1. Image Stage (No badge shifts centered product image) */}
      <div
        className={`relative ${stageStyle.aspectClass} w-full bg-[#F2F4F7] border-b border-[#111C28]/[0.06] overflow-hidden`}
      >
        {discountPct && discountPct > 0 && (
          <span className="absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-full bg-[#111C28] text-white text-[10.5px] font-semibold tracking-[0.02em] tabular-nums leading-none">
            {discountPct}% OFF
          </span>
        )}

        <button
          type="button"
          onClick={() => onRemove(slug, product.name)}
          aria-label={`Remove ${product.name} from wishlist`}
          title="Remove from wishlist"
          className="absolute top-2.5 right-2.5 z-10 w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-[#111C28]/12 bg-white/95 text-[#111C28]/75 hover:border-[#111C28] hover:text-[#111C28] flex items-center justify-center transition-colors cursor-pointer"
        >
          <Trash2 size={14} strokeWidth={1.85} />
        </button>

        <TransitionLink
          href={`/products/${slug}`}
          aria-label={`View ${product.brand} ${product.name}`}
          className={`block w-full h-full ${stageStyle.paddingClass}`}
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
            ) : staticFallback ? (
              <AccessoryArtwork
                product={staticFallback}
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

        {/* Bottom-left Compare Control */}
        <button
          type="button"
          onClick={() => onToggleCompare(slug)}
          aria-label={
            isCompared
              ? `Remove ${product.name} from compare`
              : `Compare ${product.name}`
          }
          aria-pressed={isCompared}
          className={`absolute bottom-2.5 left-2.5 z-10 h-7 px-2.5 rounded-full border inline-flex items-center justify-center gap-1 shadow-[0_1px_2px_rgba(17,28,40,0.04)] transition-colors cursor-pointer ${
            isCompared
              ? "bg-[#162332] text-white border-[#162332]"
              : "bg-white/95 border-[#111C28]/12 text-[#111C28]/80 hover:border-[#111C28] hover:text-[#111C28]"
          }`}
        >
          {isCompared ? <Check size={12} /> : <GitCompareArrows size={12} />}
          <span className="text-[10.5px] font-semibold leading-none whitespace-nowrap">
            {isCompared ? "Added to compare" : "Compare"}
          </span>
        </button>
      </div>

      {/* 2. Card Details, Pricing & Variant Selection */}
      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          {/* Brand · Series + Customer-Friendly Stock */}
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-medium text-[#475569] truncate">
              {[product.brand, product.series].filter(Boolean).join(" · ")}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${
                isLowStock
                  ? "text-amber-700"
                  : isSelectionInStock
                  ? "text-emerald-700"
                  : "text-[#64748B]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isLowStock
                    ? "bg-amber-600"
                    : isSelectionInStock
                    ? "bg-emerald-600"
                    : "bg-[#94A3B8]"
                }`}
                aria-hidden="true"
              />
              {isLowStock
                ? "Low stock"
                : isSelectionInStock
                ? "In stock"
                : variantInvalidForColour
                ? "Unavailable"
                : "Out of stock"}
            </span>
          </div>

          {/* Product Name */}
          <TransitionLink href={`/products/${slug}`} className="block">
            <h3
              className="text-[15px] sm:text-[16px] font-semibold leading-[1.26] tracking-[-0.015em] text-[#111C28] group-hover:underline decoration-[#111C28]/35 underline-offset-4 line-clamp-2 min-h-[2.5em]"
              style={{
                fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
              }}
            >
              {product.name}
            </h3>
          </TransitionLink>

          {/* Price + Genuine Historical Price Drop (distinct from MRP discount) */}
          <div className="space-y-1">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-[18px] font-bold tracking-[-0.02em] text-[#111C28] tabular-nums leading-none">
                {formatINR(priceInr)}
              </span>
              {compareAtInr && (
                <span className="text-[12px] font-medium text-[#64748B] line-through tabular-nums leading-none">
                  {formatINR(compareAtInr)}
                </span>
              )}
            </div>
            {genuinePriceDropInr && genuinePriceDropInr > 0 && (
              <p className="text-[11px] font-semibold text-emerald-700">
                Price drop: Save {formatINR(genuinePriceDropInr)} since saved
              </p>
            )}
          </div>

          {/* Compact Category-Aware Variant Selectors */}
          <div className="pt-1 space-y-2 border-t border-[#111C28]/[0.07]">
            {colourOptions.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-[#475569] block truncate">
                  Colour:{" "}
                  <span className="text-[#111C28]">{effectiveColour}</span>
                </span>
                {colourOptions.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {colourOptions.map((c) => {
                      const active = c.name === effectiveColour;
                      return (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => handleColourClick(c.name)}
                          aria-pressed={active}
                          aria-label={`Select colour ${c.name} for ${product.name}`}
                          className={`h-7 inline-flex items-center gap-1.5 px-2 rounded-full border text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? "border-[#162332] bg-[#162332] text-white"
                              : "border-[#111C28]/14 bg-[#F7F8FA] text-[#111C28] hover:border-[#111C28]"
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                            style={{ backgroundColor: c.hex }}
                            aria-hidden="true"
                          />
                          <span className="truncate max-w-[110px]">
                            {c.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {sizeOptions.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-[#475569] block">
                  {getVariantOptionHeading(product)}:{" "}
                  <span className="text-[#111C28]">{effectiveSize}</span>
                </span>
                {sizeOptions.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {sizeOptions.map((s) => {
                      const active = s.label === effectiveSize;
                      const disabled = !s.existsInColour || !s.inStock;
                      return (
                        <button
                          key={s.label}
                          type="button"
                          disabled={disabled}
                          aria-pressed={active}
                          title={
                            !s.existsInColour
                              ? `Unavailable in ${effectiveColour}`
                              : !s.inStock
                              ? "Out of stock"
                              : s.label
                          }
                          onClick={() => handleSizeClick(s.label)}
                          className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium transition-colors ${
                            disabled
                              ? "border-[#111C28]/10 bg-[#F7F8FA] text-[#94A3B8] line-through cursor-not-allowed"
                              : active
                              ? "border-[#162332] bg-[#162332] text-white cursor-pointer"
                              : "border-[#111C28]/14 bg-white text-[#111C28] hover:border-[#111C28] cursor-pointer"
                          }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                {variantInvalidForColour && (
                  <p className="text-[11px] text-amber-800">
                    Selected option is unavailable in {effectiveColour}. Choose
                    an available size.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Group: Collection / Alerts + Actions */}
        <div className="space-y-2.5 pt-2 border-t border-[#111C28]/[0.08] mt-auto">
          {/* Move to Collection + Optional Alerts */}
          {(showCollectionPicker || isSignedIn) && (
            <div className="space-y-2">
              {showCollectionPicker && collections.length > 1 && (
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="text-[#475569] shrink-0">Collection:</span>
                  <select
                    aria-label={`Move ${product.name} to collection`}
                    value={entry.collectionId ?? collections[0]?.id ?? ""}
                    onChange={(e) => onMoveCollection(slug, e.target.value)}
                    className="h-7 max-w-[165px] rounded-lg border border-[#111C28]/15 bg-[#F7F8FA] px-2 text-[11.5px] font-medium text-[#111C28] focus:outline-none focus:border-[#162332]"
                  >
                    {collections.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {isSignedIn && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    aria-pressed={entry.alertBackInStock}
                    onClick={() => onToggleAlert(slug, "alertBackInStock")}
                    className={`h-6 px-2 rounded-full border text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      entry.alertBackInStock
                        ? "bg-[#162332] text-white border-[#162332]"
                        : "border-[#111C28]/14 bg-[#F7F8FA] text-[#475569] hover:border-[#111C28] hover:text-[#111C28]"
                    }`}
                  >
                    <Bell size={10} aria-hidden="true" />
                    <span>Stock alert</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={entry.alertPriceDrop}
                    onClick={() => onToggleAlert(slug, "alertPriceDrop")}
                    className={`h-6 px-2 rounded-full border text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      entry.alertPriceDrop
                        ? "bg-[#162332] text-white border-[#162332]"
                        : "border-[#111C28]/14 bg-[#F7F8FA] text-[#475569] hover:border-[#111C28] hover:text-[#111C28]"
                    }`}
                  >
                    <Sparkles size={10} aria-hidden="true" />
                    <span>Price alert</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Custom stringing shortcut note for unstrung rackets */}
          {product.category === "racquets" && (
            <TransitionLink
              href={`/products/${slug}`}
              className="flex items-center gap-1.5 text-[11px] font-medium text-[#475569] hover:text-[#111C28]"
            >
              <SlidersHorizontal size={11} aria-hidden="true" />
              <span>Want custom stringing? Configure on product page</span>
            </TransitionLink>
          )}

          {/* Primary Add to Bag + Secondary Links */}
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={!isSelectionInStock}
              onClick={handleBagClick}
              className={`w-full h-10 px-4 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                addedFeedback
                  ? "bg-emerald-700 text-white"
                  : isSelectionInStock
                  ? "bg-[#162332] text-white hover:bg-[#0B131C]"
                  : "bg-[#E2E8F0] text-[#475569]"
              }`}
            >
              {addedFeedback ? (
                <>
                  <Check size={14} strokeWidth={2.2} />
                  <span>Added to Bag</span>
                </>
              ) : isSelectionInStock ? (
                <>
                  <ShoppingBag size={14} strokeWidth={1.9} />
                  <span>Add to Bag</span>
                </>
              ) : (
                <span>
                  {variantInvalidForColour ? "Unavailable" : "Out of stock"}
                </span>
              )}
            </button>

            <div className="grid grid-cols-2 gap-1">
              <TransitionLink
                href={`/products/${slug}`}
                className="h-7 rounded-lg inline-flex items-center justify-center gap-1 text-[11.5px] font-medium text-[#111C28]/80 hover:text-[#111C28] hover:bg-[#F3F5F8] transition-colors"
              >
                <span>View Details</span>
                <ArrowRight size={11} strokeWidth={1.9} aria-hidden="true" />
              </TransitionLink>
              <TransitionLink
                href={similarHref}
                className="h-7 rounded-lg inline-flex items-center justify-center gap-1 text-[11.5px] font-medium text-[#475569] hover:text-[#111C28] hover:bg-[#F3F5F8] transition-colors"
              >
                <span>View Similar</span>
              </TransitionLink>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
