"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Info,
  Loader2,
  RotateCcw,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { formatINR, type Product } from "@/data/products";
import { type FilterableProduct } from "@/lib/collectionFilter";
import {
  buildComparisonMatrix,
  getFriendlyAvailabilityLabel,
  getVariantHeadingForProduct,
  resolveCompareVariantSelection,
  resolveProductThumbnail,
} from "@/lib/compareSpecs";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";

interface ComparisonMatrixProps {
  compareSlugs: string[];
  items: FilterableProduct[];
  unavailableSlugs: string[];
  catalogProducts: Product[];
  catalogStatus: "idle" | "loading" | "ready" | "error";
  onRetryCatalog: () => void;
  onRemove: (slug: string) => void;
  highlightDiffs: boolean;
  onCloseContainer?: () => void;
  variant?: "modal" | "page";
}

interface VariantSelectionState {
  colour?: string;
  size?: string;
}

function getCategoryStagePadding(category: string): string {
  const cat = category.toLowerCase();
  if (cat === "racquets" || cat === "shoes" || cat === "bags") {
    return "p-1.5 sm:p-2";
  }
  return "p-2.5 sm:p-3";
}

export function ComparisonMatrix({
  compareSlugs,
  items,
  unavailableSlugs,
  catalogProducts,
  catalogStatus,
  onRetryCatalog,
  onRemove,
  highlightDiffs,
  onCloseContainer,
  variant = "modal",
}: ComparisonMatrixProps) {
  const { addToBag } = useMotionContext();
  const [selections, setSelections] = useState<
    Record<string, VariantSelectionState>
  >({});
  const [addingSlug, setAddingSlug] = useState<string | null>(null);
  const [addedSlugMap, setAddedSlugMap] = useState<Record<string, boolean>>({});
  const [columnErrors, setColumnErrors] = useState<Record<string, string>>({});

  const liveMap = useMemo(
    () => new Map(items.map((item) => [item.slug, item])),
    [items]
  );
  const unavailableSet = useMemo(
    () => new Set(unavailableSlugs),
    [unavailableSlugs]
  );

  const matrix = useMemo(() => buildComparisonMatrix(items), [items]);

  const orderedEntries = useMemo(
    () =>
      compareSlugs.map((slug) => ({
        slug,
        product: liveMap.get(slug) ?? null,
        unavailable: unavailableSet.has(slug),
      })),
    [compareSlugs, liveMap, unavailableSet]
  );

  const colCount = orderedEntries.length;

  const handleSelectColour = (slug: string, colour: string) => {
    setSelections((prev) => ({
      ...prev,
      [slug]: {
        ...prev[slug],
        colour,
      },
    }));
    setColumnErrors((prev) => {
      if (!prev[slug]) return prev;
      const next = { ...prev };
      delete next[slug];
      return next;
    });
  };

  const handleSelectSize = (slug: string, size: string) => {
    setSelections((prev) => ({
      ...prev,
      [slug]: {
        ...prev[slug],
        size,
      },
    }));
    setColumnErrors((prev) => {
      if (!prev[slug]) return prev;
      const next = { ...prev };
      delete next[slug];
      return next;
    });
  };

  const handleVariantAddToBag = async (product: FilterableProduct) => {
    if (addingSlug === product.slug) return;
    const choice = selections[product.slug] ?? {};
    const resolution = resolveCompareVariantSelection(
      product,
      choice.colour,
      choice.size
    );

    if (!resolution.canAddToBag || !resolution.resolvedVariant) {
      setColumnErrors((prev) => ({
        ...prev,
        [product.slug]:
          resolution.actionHint || "Please select an available option.",
      }));
      return;
    }

    setAddingSlug(product.slug);
    setColumnErrors((prev) => {
      if (!prev[product.slug]) return prev;
      const next = { ...prev };
      delete next[product.slug];
      return next;
    });

    try {
      let verifiedVariant = resolution.resolvedVariant;
      const verifyRes = await fetch(
        `/api/products/${encodeURIComponent(product.slug)}`
      ).catch(() => null);

      if (verifyRes) {
        if (!verifyRes.ok) {
          setColumnErrors((prev) => ({
            ...prev,
            [product.slug]:
              verifyRes.status === 404
                ? "This product is no longer available."
                : "Could not verify latest stock. Please try again.",
          }));
          return;
        }
        const verifyJson = await verifyRes.json().catch(() => null);
        const liveVariants = Array.isArray(verifyJson?.variants)
          ? verifyJson.variants
          : null;
        if (liveVariants) {
          const fresh = liveVariants.find(
            (v: {
              id?: string;
              sku?: string;
              colourName?: string;
              sizeLabel?: string;
              pricePaise?: number;
              availableOnline?: number;
              inStock?: boolean;
            }) =>
              v.sku === verifiedVariant.sku ||
              (v.colourName === verifiedVariant.colourName &&
                v.sizeLabel === verifiedVariant.sizeLabel)
          );
          if (!fresh || !fresh.inStock || (fresh.availableOnline ?? 0) <= 0) {
            setColumnErrors((prev) => ({
              ...prev,
              [product.slug]:
                "Selected option just went out of stock. Choose another option.",
            }));
            return;
          }
          verifiedVariant = {
            ...verifiedVariant,
            id: fresh.id ?? verifiedVariant.id,
            pricePaise:
              typeof fresh.pricePaise === "number"
                ? fresh.pricePaise
                : verifiedVariant.pricePaise,
            availableOnline:
              typeof fresh.availableOnline === "number"
                ? fresh.availableOnline
                : verifiedVariant.availableOnline,
            inStock: Boolean(fresh.inStock),
          };
        }
      }

      const staticMatch = catalogProducts.find((p) => p.slug === product.slug);
      const imageSrc = resolveProductThumbnail(
        product,
        staticMatch,
        verifiedVariant.colourName
      );

      addToBag({
        slug: product.slug,
        variantId: verifiedVariant.id,
        sku: verifiedVariant.sku,
        category: product.category,
        name: product.name,
        brand: product.brand,
        price: (verifiedVariant.pricePaise / 100),
        racketPrice: (verifiedVariant.pricePaise / 100),
        image: imageSrc,
        size: verifiedVariant.sizeLabel || "Standard",
        colour: verifiedVariant.colourName || "Standard",
        quantity: 1,
      });

      setAddedSlugMap((prev) => ({ ...prev, [product.slug]: true }));
      window.setTimeout(() => {
        setAddedSlugMap((prev) => ({ ...prev, [product.slug]: false }));
      }, 1800);
    } finally {
      setAddingSlug(null);
    }
  };

  if (
    catalogStatus === "loading" &&
    items.length === 0 &&
    unavailableSlugs.length === 0
  ) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: Math.max(1, colCount) }).map((_, i) => (
          <div
            key={i}
            className="h-[340px] rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] animate-pulse"
          />
        ))}
      </div>
    );
  }

  const minTableWidthClass =
    colCount <= 1
      ? "min-w-[340px] max-w-[660px]"
      : colCount === 2
      ? "min-w-[540px] lg:min-w-full lg:table-fixed"
      : colCount === 3
      ? "min-w-[760px] xl:min-w-full xl:table-fixed"
      : "min-w-[960px] xl:min-w-full xl:table-fixed";

  const wrapperScrollClass =
    variant === "modal"
      ? "overflow-x-auto overscroll-x-contain rounded-2xl border border-[#111C28]/12 bg-white"
      : "overflow-auto max-h-[78vh] rounded-2xl border border-[#111C28]/12 bg-white";

  return (
    <div className="space-y-3.5">
      {catalogStatus === "error" && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-amber-950"
        >
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
            <span>
              Could not load live product specifications and stock right now.
            </span>
          </div>
          <button
            type="button"
            onClick={onRetryCatalog}
            className="h-8 px-3.5 rounded-full bg-white border border-amber-300 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-amber-500"
          >
            <RotateCcw size={12} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {matrix.isMixedCategory && (
        <div className="rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] px-3.5 py-2.5 flex items-start gap-2 text-[12px] sm:text-[12.5px] text-[#475569]">
          <Info size={14} className="text-[#162332] shrink-0 mt-0.5" />
          <span>
            You&apos;re comparing products across{" "}
            <strong className="font-semibold text-[#111C28]">
              {matrix.distinctCategoryLabels.length > 2
                ? `${matrix.distinctCategoryLabels
                    .slice(0, -1)
                    .join(", ")} and ${
                    matrix.distinctCategoryLabels[
                      matrix.distinctCategoryLabels.length - 1
                    ]
                  }`
                : matrix.distinctCategoryLabels.join(" and ")}
            </strong>
            . Product overview details appear first, followed by
            category-specific specifications.
          </span>
        </div>
      )}

      <div
        className={wrapperScrollClass}
      >
        <table
          className={`w-full border-collapse text-left ${minTableWidthClass}`}
        >
          {/* Sticky Top Product Names & Prices Header (Compact, zero oversized empty left corner) */}
          <thead className="sticky top-0 z-30">
            <tr className="border-b border-[#111C28]/12">
              <th
                scope="col"
                className="sticky left-0 z-40 bg-[#FAFBFD] w-[124px] min-w-[124px] sm:w-[170px] sm:min-w-[170px] px-3 sm:px-4 py-3 border-r border-[#111C28]/10 align-middle"
              >
                <span className="text-[11.5px] font-semibold text-[#475569] block">
                  Products
                </span>
              </th>

              {orderedEntries.map((entry) => {
                if (entry.unavailable || !entry.product) {
                  return (
                    <th
                      key={entry.slug}
                      scope="col"
                      className="bg-[#FAFBFD] px-3.5 py-3 min-w-[205px] border-r border-[#111C28]/10 last:border-r-0 align-middle font-normal"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-[#64748B]">
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[#94A3B8]"
                              aria-hidden="true"
                            />
                            Currently unavailable
                          </span>
                          <p className="text-[13.5px] font-semibold text-[#111C28] capitalize truncate mt-0.5">
                            {entry.slug.replaceAll("-", " ")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemove(entry.slug)}
                          aria-label={`Remove ${entry.slug} from comparison`}
                          className="w-7 h-7 rounded-full border border-[#111C28]/12 bg-white text-[#475569] hover:text-[#111C28] hover:border-[#111C28] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </th>
                  );
                }

                const product = entry.product;
                const choice = selections[product.slug] ?? {};
                const variantState = resolveCompareVariantSelection(
                  product,
                  choice.colour,
                  choice.size
                );
                const priceInr = (variantState.unitPricePaise / 100);
                const compareInr =
                  product.compareAtPricePaise &&
                  product.compareAtPricePaise > variantState.unitPricePaise
                    ? (product.compareAtPricePaise / 100)
                    : null;

                return (
                  <th
                    key={product.slug}
                    scope="col"
                    className="bg-white/95 backdrop-blur-sm px-3.5 py-2.5 min-w-[210px] border-r border-[#111C28]/10 last:border-r-0 align-top font-normal"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10.5px] font-medium text-[#475569] block truncate">
                          {[product.brand, product.series].filter(Boolean).join(" · ")}
                        </span>
                        <TransitionLink
                          href={`/products/${product.slug}`}
                          onClick={onCloseContainer}
                          className="text-[14px] font-semibold text-[#111C28] leading-snug hover:underline underline-offset-4 line-clamp-1 block"
                          style={{
                            fontFamily:
                              'var(--font-inter-tight), "Inter Tight", sans-serif',
                          }}
                        >
                          {product.name}
                        </TransitionLink>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                          <span className="text-[14px] font-bold text-[#111C28] tabular-nums">
                            {formatINR(priceInr)}
                          </span>
                          {compareInr && (
                            <span className="text-[11px] text-[#64748B] line-through tabular-nums">
                              {formatINR(compareInr)}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemove(product.slug)}
                        aria-label={`Remove ${product.name} from comparison`}
                        title="Remove product"
                        className="w-9 h-9 sm:w-7 sm:h-7 rounded-full border border-[#111C28]/12 bg-white text-[#475569] hover:text-[#111C28] hover:border-[#111C28] flex items-center justify-center shrink-0 transition-colors cursor-pointer mt-0.5"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#111C28]/10 text-[13px]">
            {/* Row 2: Large Category-Aware Product Image Stage + Compact Options & Actions */}
            <tr className="bg-white align-top">
              <th
                scope="row"
                className="sticky left-0 z-10 bg-[#FAFBFD] px-3 sm:px-4 py-3.5 border-r border-[#111C28]/10 font-medium text-[#475569] align-top"
              >
                <span className="text-[12px] block">Image &amp; options</span>
              </th>

              {orderedEntries.map((entry) => {
                if (entry.unavailable || !entry.product) {
                  return (
                    <td
                      key={entry.slug}
                      className="p-3.5 border-r border-[#111C28]/10 last:border-r-0 bg-[#F7F8FA]/50 align-top"
                    >
                      <div className="h-[180px] sm:h-[205px] rounded-xl bg-white border border-[#111C28]/10 flex items-center justify-center p-4 text-center mb-3">
                        <span className="text-[12px] text-[#64748B]">
                          This product is no longer listed in the catalogue.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemove(entry.slug)}
                        className="h-9 w-full rounded-xl border border-[#111C28]/15 bg-white text-[12px] font-semibold text-[#111C28] hover:border-[#111C28] cursor-pointer"
                      >
                        Remove product
                      </button>
                    </td>
                  );
                }

                const product = entry.product;
                const staticProd = catalogProducts.find(
                  (p) => p.slug === product.slug
                );
                const choice = selections[product.slug] ?? {};
                const variantState = resolveCompareVariantSelection(
                  product,
                  choice.colour,
                  choice.size
                );

                const priceInr = (variantState.unitPricePaise / 100);
                const compareInr =
                  product.compareAtPricePaise &&
                  product.compareAtPricePaise > variantState.unitPricePaise
                    ? (product.compareAtPricePaise / 100)
                    : null;
                const discountPct = compareInr
                  ? Math.round(((compareInr - priceInr) / compareInr) * 100)
                  : null;

                const imageSrc = resolveProductThumbnail(
                  product,
                  staticProd,
                  variantState.selectedColour
                );
                const availability = variantState.resolvedVariant
                  ? getFriendlyAvailabilityLabel(
                      product,
                      variantState.resolvedVariant
                    )
                  : getFriendlyAvailabilityLabel(product);
                const isAdded = Boolean(addedSlugMap[product.slug]);
                const isAdding = addingSlug === product.slug;
                const errText = columnErrors[product.slug];
                const stagePad = getCategoryStagePadding(product.category);

                return (
                  <td
                    key={product.slug}
                    className="p-3 sm:p-3.5 border-r border-[#111C28]/10 last:border-r-0 align-top"
                  >
                    <div className="flex flex-col gap-2.5">
                      {/* Large Image Stage with minimal whitespace */}
                      <div
                        className={`relative h-[185px] sm:h-[210px] w-full rounded-xl bg-[#F2F4F7] border border-[#111C28]/[0.06] overflow-hidden ${stagePad}`}
                      >
                        {discountPct && discountPct > 0 && (
                          <span className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-full bg-[#111C28] text-white text-[10px] font-semibold tabular-nums">
                            {discountPct}% OFF
                          </span>
                        )}
                        <span
                          className={`absolute bottom-2 left-2 z-10 px-2 py-0.5 rounded-full bg-white/95 border border-[#111C28]/10 inline-flex items-center gap-1 text-[10.5px] font-medium ${
                            availability.status === "low_stock"
                              ? "text-amber-700"
                              : availability.status === "in_stock"
                              ? "text-emerald-700"
                              : "text-[#64748B]"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              availability.status === "low_stock"
                                ? "bg-amber-500"
                                : availability.status === "in_stock"
                                ? "bg-emerald-600"
                                : "bg-[#94A3B8]"
                            }`}
                            aria-hidden="true"
                          />
                          {availability.label}
                        </span>

                        <TransitionLink
                          href={`/products/${product.slug}`}
                          onClick={onCloseContainer}
                          className="relative block w-full h-full"
                        >
                          {imageSrc ? (
                            <Image
                              src={imageSrc}
                              unoptimized={/^https?:\/\//i.test(imageSrc)}
                              alt={`${product.brand} ${product.name}`}
                              fill
                              sizes="(max-width: 640px) 210px, 280px"
                              className="object-contain object-center transition-transform duration-300 hover:scale-[1.03]"
                            />
                          ) : staticProd ? (
                            <div className="w-full h-full flex items-center justify-center p-2">
                              <AccessoryArtwork
                                product={staticProd}
                                className="max-h-full max-w-full"
                              />
                            </div>
                          ) : null}
                        </TransitionLink>
                      </div>

                      {/* Compact Variant Selectors */}
                      <div className="space-y-1.5">
                        {variantState.colourOptions.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[11px] text-[#475569] block">
                              Colour:{" "}
                              <span className="font-medium text-[#111C28]">
                                {variantState.selectedColour || "Select"}
                              </span>
                            </span>
                            {variantState.colourOptions.length > 1 && (
                              <div className="flex flex-wrap gap-1">
                                {variantState.colourOptions.map((c) => {
                                  const active =
                                    c.name === variantState.selectedColour;
                                  return (
                                    <button
                                      key={c.name}
                                      type="button"
                                      aria-pressed={active}
                                      onClick={() =>
                                        handleSelectColour(product.slug, c.name)
                                      }
                                      className={`h-6.5 px-2 rounded-full border text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                        active
                                          ? "border-[#162332] bg-[#162332] text-white"
                                          : "border-[#111C28]/14 bg-[#F7F8FA] text-[#111C28] hover:border-[#111C28]"
                                      }`}
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full border border-black/20 shrink-0"
                                        style={{ backgroundColor: c.hex }}
                                        aria-hidden="true"
                                      />
                                      <span className="truncate max-w-[90px]">
                                        {c.name}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {variantState.sizeOptions.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[11px] text-[#475569] block">
                              {getVariantHeadingForProduct(product)}:{" "}
                              <span className="font-medium text-[#111C28]">
                                {variantState.selectedSize || "Select"}
                              </span>
                            </span>
                            {variantState.sizeOptions.length > 1 && (
                              <div className="flex flex-wrap gap-1">
                                {variantState.sizeOptions.map((s) => {
                                  const active =
                                    s.label === variantState.selectedSize;
                                  const disabled =
                                    !s.existsInColour || !s.inStock;
                                  return (
                                    <button
                                      key={s.label}
                                      type="button"
                                      disabled={disabled}
                                      aria-pressed={active}
                                      onClick={() =>
                                        handleSelectSize(product.slug, s.label)
                                      }
                                      title={
                                        !s.existsInColour
                                          ? `Unavailable in ${variantState.selectedColour}`
                                          : !s.inStock
                                          ? "Out of stock"
                                          : s.label
                                      }
                                      className={`h-6.5 px-2 rounded-lg border text-[10.5px] font-medium transition-colors ${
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
                          </div>
                        )}

                        {errText && (
                          <p
                            role="alert"
                            className="text-[11px] font-medium text-red-700"
                          >
                            {errText}
                          </p>
                        )}
                      </div>

                      {/* Compact Action Controls */}
                      <div className="space-y-1.5 pt-1">
                        <button
                          type="button"
                          disabled={
                            !variantState.canAddToBag || isAdding || isAdded
                          }
                          onClick={() => handleVariantAddToBag(product)}
                          className={`w-full h-9 px-3 rounded-xl text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            isAdded
                              ? "bg-emerald-700 text-white"
                              : variantState.canAddToBag
                              ? "bg-[#162332] text-white hover:bg-[#0B131C] cursor-pointer"
                              : "bg-[#E2E8F0] text-[#475569] cursor-not-allowed"
                          }`}
                        >
                          {isAdding ? (
                            <>
                              <Loader2 size={13} className="animate-spin" />
                              <span>Verifying stock...</span>
                            </>
                          ) : isAdded ? (
                            <>
                              <Check size={13} />
                              <span>Added to bag</span>
                            </>
                          ) : variantState.canAddToBag ? (
                            <>
                              <ShoppingBag size={13} />
                              <span>Add to bag</span>
                            </>
                          ) : (
                            <span className="truncate">
                              {variantState.actionHint || "Unavailable"}
                            </span>
                          )}
                        </button>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          {product.category === "racquets" && (
                            <TransitionLink
                              href={`/products/${product.slug}#custom-stringing`}
                              onClick={onCloseContainer}
                              className="text-[11.5px] font-medium text-[#162332] hover:underline underline-offset-4 inline-flex items-center gap-1"
                            >
                              <span>Customize stringing</span>
                              <ArrowRight size={11} />
                            </TransitionLink>
                          )}

                          <TransitionLink
                            href={`/products/${product.slug}`}
                            onClick={onCloseContainer}
                            className="text-[11.5px] font-medium text-[#475569] hover:text-[#111C28] inline-flex items-center gap-1 ml-auto"
                          >
                            <span>View details</span>
                            <ArrowRight size={11} />
                          </TransitionLink>
                        </div>
                      </div>
                    </div>
                  </td>
                );
              })}
            </tr>

            {/* Product Overview Rows */}
            {matrix.commonRows.length > 0 && (
              <tr>
                <th
                  colSpan={1 + orderedEntries.length}
                  scope="colgroup"
                  className="bg-[#F2F4F7] px-3 sm:px-4 py-2 text-[11.5px] font-semibold text-[#111C28] border-y border-[#111C28]/10"
                >
                  Product overview
                </th>
              </tr>
            )}

            {matrix.commonRows.map((row) => {
              const highlight = highlightDiffs && row.isDifferent;
              return (
                <tr
                  key={row.key}
                  data-diff-row={row.isDifferent ? "true" : "false"}
                  className={highlight ? "bg-[#E5EEF8]" : "bg-white"}
                >
                  <th
                    scope="row"
                    className={`sticky left-0 z-10 px-3 sm:px-4 py-2.5 border-r border-[#111C28]/10 font-medium ${
                      highlight
                        ? "bg-[#DCE8F5] text-[#111C28] border-l-[3px] border-l-[#162332]"
                        : "bg-[#FAFBFD] text-[#475569]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{row.label}</span>
                      {highlight && (
                        <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#162332]/10 text-[#162332] text-[9.5px] font-semibold shrink-0">
                          Differs
                        </span>
                      )}
                    </div>
                  </th>
                  {orderedEntries.map((entry) => {
                    if (entry.unavailable || !entry.product) {
                      return (
                        <td
                          key={entry.slug}
                          className="px-3.5 py-2.5 border-r border-[#111C28]/10 last:border-r-0 text-[#94A3B8]"
                        >
                          —
                        </td>
                      );
                    }
                    const itemIdx = items.findIndex(
                      (i) => i.slug === entry.slug
                    );
                    const val = itemIdx >= 0 ? row.values[itemIdx] : "—";
                    return (
                      <td
                        key={entry.slug}
                        className={`px-3.5 py-2.5 border-r border-[#111C28]/10 last:border-r-0 ${
                          highlight
                            ? "font-semibold text-[#111C28]"
                            : "text-[#111C28]"
                        }`}
                      >
                        {val}
                      </td>
                    );
                  })}
                </tr>
              );
            })}

            {/* Category-Specific Sections */}
            {matrix.categorySections.map((section) => (
              <React.Fragment key={section.id}>
                <tr>
                  <th
                    colSpan={1 + orderedEntries.length}
                    scope="colgroup"
                    className="bg-[#F2F4F7] px-3 sm:px-4 py-2 text-[11.5px] font-semibold text-[#111C28] border-y border-[#111C28]/10"
                  >
                    {section.title}
                  </th>
                </tr>
                {section.rows.map((row) => {
                  const highlight = highlightDiffs && row.isDifferent;
                  return (
                    <tr
                      key={row.key}
                      data-diff-row={row.isDifferent ? "true" : "false"}
                      className={highlight ? "bg-[#E5EEF8]" : "bg-white"}
                    >
                      <th
                        scope="row"
                        className={`sticky left-0 z-10 px-3 sm:px-4 py-2.5 border-r border-[#111C28]/10 font-medium ${
                          highlight
                            ? "bg-[#DCE8F5] text-[#111C28] border-l-[3px] border-l-[#162332]"
                            : "bg-[#FAFBFD] text-[#475569]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{row.label}</span>
                          {highlight && (
                            <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#162332]/10 text-[#162332] text-[9.5px] font-semibold shrink-0">
                              Differs
                            </span>
                          )}
                        </div>
                      </th>
                      {orderedEntries.map((entry) => {
                        if (entry.unavailable || !entry.product) {
                          return (
                            <td
                              key={entry.slug}
                              className="px-3.5 py-2.5 border-r border-[#111C28]/10 last:border-r-0 text-[#94A3B8]"
                            >
                              —
                            </td>
                          );
                        }
                        const itemIdx = items.findIndex(
                          (i) => i.slug === entry.slug
                        );
                        const val = itemIdx >= 0 ? row.values[itemIdx] : "—";
                        const muted =
                          val === "—" || val === "Not specified";
                        return (
                          <td
                            key={entry.slug}
                            className={`px-3.5 py-2.5 border-r border-[#111C28]/10 last:border-r-0 ${
                              muted
                                ? "text-[#64748B]"
                                : highlight
                                ? "font-semibold text-[#111C28]"
                                : "text-[#111C28]"
                            }`}
                          >
                            {val}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
