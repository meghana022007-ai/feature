"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Loader2, X } from "lucide-react";
import { PRODUCTS, formatINR } from "@/data/products";
import type { BagItemInput } from "@/providers/MotionProvider";
import type { CatalogStringOption as StringingOptionProduct } from "@/lib/server/stringing";
import type { RevalidatedVariantOption } from "@/lib/server/cart";

interface StringingApiResponse {
  serviceAvailable: boolean;
  serviceChargePaise: number | null;
  racketMinTensionLbs?: number | null;
  racketMaxTensionLbs: number | null;
  tensionOptionsLbs: number[];
  strings: StringingOptionProduct[];
}

export function CartItemEditor({
  item,
  availableVariants,
  isRacket,
  onSave,
  onCancel,
}: {
  item: BagItemInput;
  availableVariants: RevalidatedVariantOption[];
  isRacket: boolean;
  onSave: (updated: BagItemInput) => void;
  onCancel: () => void;
}) {
  const [selectedColour, setSelectedColour] = useState(
    item.colour || availableVariants[0]?.colourName || "Standard"
  );
  const [selectedSize, setSelectedSize] = useState(
    item.size || availableVariants[0]?.sizeLabel || "Standard"
  );

  const colourOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of availableVariants) {
      if (!map.has(v.colourName)) {
        map.set(v.colourName, v.colourHex || "#162332");
      }
    }
    return Array.from(map.entries()).map(([name, hex]) => ({ name, hex }));
  }, [availableVariants]);

  const sizeOptions = useMemo(() => {
    const uniqueSizes = Array.from(
      new Set(availableVariants.map((v) => v.sizeLabel))
    );
    return uniqueSizes.map((label) => {
      const match = availableVariants.find(
        (v) => v.colourName === selectedColour && v.sizeLabel === label
      );
      return {
        label,
        existsInColour: Boolean(match),
        inStock: match ? match.inStock && match.availableOnline > 0 : false,
        availableOnline: match?.availableOnline ?? 0,
        variant: match ?? null,
      };
    });
  }, [availableVariants, selectedColour]);

  const matchedVariant = useMemo(() => {
    if (availableVariants.length === 0) return null;
    return (
      availableVariants.find(
        (v) =>
          v.colourName === selectedColour && v.sizeLabel === selectedSize
      ) ?? null
    );
  }, [availableVariants, selectedColour, selectedSize]);

  // Stringing state (rackets only)
  const [loadingStringing, setLoadingStringing] = useState(isRacket);
  const [apiData, setApiData] = useState<StringingApiResponse | null>(null);
  const [mode, setMode] = useState<"standard" | "custom">(
    item.stringing?.mode ?? "standard"
  );
  const [stringSlug, setStringSlug] = useState<string>(
    item.stringing?.stringSlug ?? ""
  );
  const [tensionLbs, setTensionLbs] = useState<number>(
    item.stringing?.tensionLbs ?? 24
  );

  useEffect(() => {
    if (!isRacket) return;
    let active = true;
    const params = new URLSearchParams({ slug: item.slug });
    if (selectedSize && selectedSize !== "Standard") {
      params.set("size", selectedSize);
    }
    const raf = window.requestAnimationFrame(() => setLoadingStringing(true));
    fetch(`/api/stringing/options?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: StringingApiResponse | null) => {
        if (!active || !json) return;
        setApiData(json);
        if (!json.serviceAvailable) {
          setMode("standard");
        }
        const inStock = json.strings.filter((s) => s.inStock);
        if (inStock.length > 0) {
          setStringSlug((prev) =>
            inStock.some((s) => s.slug === prev) ? prev : inStock[0].slug
          );
        }
        if (json.tensionOptionsLbs.length > 0) {
          setTensionLbs((prev) =>
            json.tensionOptionsLbs.includes(prev)
              ? prev
              : json.tensionOptionsLbs.includes(24)
              ? 24
              : json.tensionOptionsLbs[0]
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingStringing(false);
      });
    return () => {
      window.cancelAnimationFrame(raf);
      active = false;
    };
  }, [isRacket, item.slug, selectedSize]);

  const staticFallback = PRODUCTS.find((p) => p.slug === item.slug);
  const baseUnitPriceInr = matchedVariant
    ? Math.round(matchedVariant.pricePaise / 100)
    : item.racketPrice ?? staticFallback?.price ?? item.price;

  const selectedString =
    apiData?.strings.find((s) => s.slug === stringSlug && s.inStock) ?? null;
  const serviceChargeInr =
    typeof apiData?.serviceChargePaise === "number"
      ? Math.round(apiData.serviceChargePaise / 100)
      : null;

  const canUseCustomStringing =
    isRacket &&
    Boolean(apiData?.serviceAvailable) &&
    selectedString !== null &&
    serviceChargeInr !== null &&
    (apiData?.tensionOptionsLbs ?? []).includes(tensionLbs) &&
    selectedString.availableOnline >= 1;

  const variantValidAndInStock =
    availableVariants.length === 0 ||
    Boolean(
      matchedVariant &&
        matchedVariant.inStock &&
        matchedVariant.availableOnline > 0
    );

  const clampedQty = matchedVariant
    ? Math.max(
        1,
        Math.min(
          item.quantity,
          mode === "custom" && canUseCustomStringing && selectedString
            ? Math.min(
                matchedVariant.availableOnline,
                selectedString.availableOnline
              )
            : matchedVariant.availableOnline
        )
      )
    : item.quantity;

  const nextUnitPrice =
    mode === "custom" &&
    canUseCustomStringing &&
    selectedString &&
    serviceChargeInr !== null
      ? baseUnitPriceInr +
        Math.round(selectedString.pricePaise / 100) +
        serviceChargeInr
      : baseUnitPriceInr;

  const canSave =
    variantValidAndInStock &&
    (mode === "standard" || canUseCustomStringing);

  const handleColourPick = (nextColour: string) => {
    setSelectedColour(nextColour);
    const sameSizeValid = availableVariants.some(
      (v) =>
        v.colourName === nextColour &&
        v.sizeLabel === selectedSize &&
        v.inStock &&
        v.availableOnline > 0
    );
    if (!sameSizeValid) {
      const firstValid = availableVariants.find(
        (v) =>
          v.colourName === nextColour && v.inStock && v.availableOnline > 0
      );
      setSelectedSize(firstValid?.sizeLabel ?? "");
    }
  };

  const handleSave = () => {
    if (!canSave) return;
    const staticColour = staticFallback?.colours.find(
      (c) => c.name.toLowerCase() === selectedColour.toLowerCase()
    );
    const resolvedImage =
      staticColour?.front || item.image || staticFallback?.front || "";

    if (mode === "custom" && canUseCustomStringing && selectedString && serviceChargeInr !== null) {
      onSave({
        ...item,
        variantId: matchedVariant?.id ?? item.variantId,
        sku: matchedVariant?.sku ?? item.sku,
        colour: matchedVariant?.colourName ?? selectedColour,
        size: matchedVariant?.sizeLabel ?? selectedSize,
        image: resolvedImage,
        quantity: clampedQty,
        price: nextUnitPrice,
        racketPrice: baseUnitPriceInr,
        stringing: {
          mode: "custom",
          stringSlug: selectedString.slug,
          stringVariantId: selectedString.variantId,
          stringSku: selectedString.sku,
          stringName: selectedString.name,
          stringGauge: selectedString.thickness,
          stringPrice: Math.round(selectedString.pricePaise / 100),
          tensionLbs,
          serviceCharge: serviceChargeInr,
        },
      });
      return;
    }

    onSave({
      ...item,
      variantId: matchedVariant?.id ?? item.variantId,
      sku: matchedVariant?.sku ?? item.sku,
      colour: matchedVariant?.colourName ?? selectedColour,
      size: matchedVariant?.sizeLabel ?? selectedSize,
      image: resolvedImage,
      quantity: clampedQty,
      price: baseUnitPriceInr,
      racketPrice: baseUnitPriceInr,
      stringing: undefined,
    });
  };

  return (
    <div className="mt-3.5 rounded-xl border border-[#111C28]/14 bg-[#F7F8FA] p-4 space-y-3.5 text-[12.5px]">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#111C28]/10">
        <span className="font-semibold text-[#111C28]">
          Edit product options
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close options editor"
          className="text-[#475569] hover:text-[#111C28] p-1 rounded-lg hover:bg-white cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      {/* Colour Picker */}
      {colourOptions.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11.5px] font-medium text-[#475569] block">
            Colour:{" "}
            <strong className="text-[#111C28]">{selectedColour}</strong>
          </span>
          <div className="flex flex-wrap gap-1.5">
            {colourOptions.map((c) => {
              const active = c.name === selectedColour;
              return (
                <button
                  key={c.name}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleColourPick(c.name)}
                  className={`h-8 px-2.5 rounded-full border text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? "bg-[#162332] text-white border-[#162332]"
                      : "bg-white text-[#111C28] border-[#111C28]/15 hover:border-[#111C28]"
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                    style={{ backgroundColor: c.hex }}
                    aria-hidden="true"
                  />
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Size / Weight & Grip Picker */}
      {sizeOptions.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11.5px] font-medium text-[#475569] block">
            {isRacket ? "Weight & grip" : "Option"}:{" "}
            <strong className="text-[#111C28]">
              {selectedSize || "Select option"}
            </strong>
          </span>
          <div className="flex flex-wrap gap-1.5">
            {sizeOptions.map((s) => {
              const active = s.label === selectedSize;
              const disabled = !s.existsInColour || !s.inStock;
              return (
                <button
                  key={s.label}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => setSelectedSize(s.label)}
                  className={`h-8 px-3 rounded-lg border text-[11.5px] font-medium transition-colors ${
                    disabled
                      ? "border-[#111C28]/10 bg-[#F2F4F7] text-[#94A3B8] line-through cursor-not-allowed"
                      : active
                      ? "bg-[#162332] text-white border-[#162332] cursor-pointer"
                      : "bg-white text-[#111C28] border-[#111C28]/15 hover:border-[#111C28] cursor-pointer"
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Custom Stringing Options (Rackets Only) */}
      {isRacket && (
        <div className="space-y-2.5 pt-2 border-t border-[#111C28]/10">
          {loadingStringing ? (
            <div className="flex items-center gap-2 text-[#475569] py-1">
              <Loader2 size={14} className="animate-spin" />
              <span>Checking stringing availability...</span>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setMode("standard")}
                  className={`px-3 py-1.5 rounded-full border text-[11.5px] font-semibold cursor-pointer transition-colors ${
                    mode === "standard"
                      ? "bg-[#162332] text-white border-[#162332]"
                      : "bg-white text-[#111C28] border-[#111C28]/15"
                  }`}
                >
                  Standard racket ({formatINR(baseUnitPriceInr)})
                </button>

                <button
                  type="button"
                  disabled={!apiData?.serviceAvailable}
                  onClick={() => {
                    if (apiData?.serviceAvailable) setMode("custom");
                  }}
                  className={`px-3 py-1.5 rounded-full border text-[11.5px] font-semibold transition-colors ${
                    !apiData?.serviceAvailable
                      ? "bg-[#F2F4F7] text-[#64748B] border-[#111C28]/10 cursor-not-allowed"
                      : mode === "custom"
                      ? "bg-[#162332] text-white border-[#162332] cursor-pointer"
                      : "bg-white text-[#111C28] border-[#111C28]/15 cursor-pointer"
                  }`}
                >
                  Custom stringing
                  {!apiData?.serviceAvailable ? " (Unavailable)" : ""}
                </button>
              </div>

              {mode === "custom" && apiData?.serviceAvailable && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-[#475569] block mb-1">
                      String model
                    </label>
                    <select
                      value={stringSlug}
                      onChange={(e) => setStringSlug(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[#111C28]/15 bg-white px-2.5 text-[12px] text-[#111C28]"
                    >
                      {apiData.strings.map((s) => (
                        <option
                          key={s.slug}
                          value={s.slug}
                          disabled={!s.inStock}
                        >
                          {s.name} ({s.thickness}) —{" "}
                          {formatINR(Math.round(s.pricePaise / 100))}
                          {!s.inStock ? " (Out of stock)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#475569] block mb-1">
                      Tension ({apiData.racketMinTensionLbs}–
                      {apiData.racketMaxTensionLbs} lbs)
                    </label>
                    <select
                      value={tensionLbs}
                      onChange={(e) => setTensionLbs(Number(e.target.value))}
                      className="w-full h-9 rounded-lg border border-[#111C28]/15 bg-white px-2.5 text-[12px] text-[#111C28]"
                    >
                      {apiData.tensionOptionsLbs.map((lbs) => (
                        <option key={lbs} value={lbs}>
                          {lbs} lbs
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#111C28]/10">
        <span className="text-[12px] font-medium text-[#111C28] tabular-nums">
          Configured unit price:{" "}
          <strong>{formatINR(nextUnitPrice)}</strong>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-8 px-3 rounded-full border border-[#111C28]/15 bg-white text-[#111C28] text-[11.5px] font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={handleSave}
            className="h-8 px-4 rounded-full bg-[#162332] text-white text-[11.5px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}
