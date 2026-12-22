"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { ArrowRight, Check, Info } from "lucide-react";
import { PRODUCTS, Product, formatINR } from "@/data/products";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";
import type { CatalogStringOption as StringingOptionProduct } from "@/lib/server/stringing";

const PRODUCTS_BY_SLUG = new Map(PRODUCTS.map((p) => [p.slug, p]));

export interface CustomStringingSelection {
  mode: "standard" | "custom";
  canPurchaseCustom: boolean;
  selectedString: StringingOptionProduct | null;
  selectedTensionLbs: number | null;
  serviceChargeInr: number | null;
  configuredTotalInr: number;
}

interface StringingApiResponse {
  serviceAvailable: boolean;
  storeServiceConfigured?: boolean;
  isFree?: boolean;
  serviceChargePaise: number | null;
  factoryStringing?: "unstrung" | "strung" | null;
  racketMinTensionLbs?: number | null;
  racketMaxTensionLbs: number | null;
  recommendedTension: string | null;
  tensionOptionsLbs: number[];
  strings: StringingOptionProduct[];
  missingRequirements: string[];
}

interface StringingConfiguratorProps {
  product: Product;
  racketPriceInr: number;
  quantity?: number;
  selectedColour: string;
  selectedSize: string;
  variantSupportsStringing: boolean;
  onChange: (selection: CustomStringingSelection) => void;
}

function formatShortPerformance(str: StringingOptionProduct): string {
  const raw = str.description?.trim() ?? "";
  if (!raw) return "";
  const afterFor =
    raw.match(/\bengineered for\s+([^.]+)/i)?.[1] ??
    raw.match(/\bbuilt for\s+([^.]+)/i)?.[1];
  const candidate = afterFor
    ? afterFor.charAt(0).toUpperCase() + afterFor.slice(1)
    : raw.split(".")[0] ?? raw;
  return candidate.length > 68
    ? `${candidate.slice(0, 65).trimEnd()}…`
    : candidate;
}

export function StringingConfigurator({
  product,
  racketPriceInr,
  quantity = 1,
  selectedColour,
  selectedSize,
  variantSupportsStringing,
  onChange,
}: StringingConfiguratorProps) {
  const [requestedMode, setRequestedMode] = useState<"standard" | "custom">(
    "standard"
  );
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [apiData, setApiData] = useState<StringingApiResponse | null>(null);
  const [selectedStringSlug, setSelectedStringSlug] = useState<string>("");

  const variantKey = `${selectedColour}::${selectedSize}`;
  const [tensionSelection, setTensionSelection] = useState<{
    variantKey: string;
    lbs: number | null;
  }>({ variantKey, lbs: null });

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ slug: product.slug });
    if (selectedColour) params.set("colour", selectedColour);
    if (selectedSize && selectedSize !== "Select option") {
      params.set("size", selectedSize);
    }

    const raf = window.requestAnimationFrame(() => {
      setFetchError(false);
      setLoading(true);
    });

    fetch(`/api/stringing/options?${params.toString()}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((json: StringingApiResponse | null) => {
        if (!active || !json) return;
        setFetchError(false);
        setApiData(json);
        const firstInStock = json.strings.find((s) => s.inStock) ?? null;
        if (firstInStock) {
          setSelectedStringSlug((prev) => {
            const stillInStock = json.strings.some(
              (s) => s.slug === prev && s.inStock
            );
            return stillInStock ? prev : firstInStock.slug;
          });
        }
      })
      .catch(() => {
        if (active) setFetchError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      window.cancelAnimationFrame(raf);
      active = false;
    };
  }, [product.slug, selectedColour, selectedSize, retryTick]);

  const racketMinTension =
    typeof apiData?.racketMinTensionLbs === "number" &&
    apiData.racketMinTensionLbs > 0
      ? apiData.racketMinTensionLbs
      : null;

  const racketMaxTension =
    typeof apiData?.racketMaxTensionLbs === "number" &&
    apiData.racketMaxTensionLbs > 0
      ? apiData.racketMaxTensionLbs
      : null;

  const serviceChargeInr =
    typeof apiData?.serviceChargePaise === "number" &&
    apiData.serviceChargePaise >= 0
      ? Math.round(apiData.serviceChargePaise / 100)
      : null;

  const allStrings = useMemo(() => apiData?.strings ?? [], [apiData]);
  const inStockStrings = useMemo(
    () => allStrings.filter((s) => s.inStock),
    [allStrings]
  );

  const supportedTensions = useMemo(() => {
    if (racketMaxTension === null) return [];
    const base = apiData?.tensionOptionsLbs ?? [];
    return base.filter(
      (lbs) =>
        (racketMinTension === null || lbs >= racketMinTension) &&
        lbs <= racketMaxTension
    );
  }, [apiData, racketMinTension, racketMaxTension]);

  // Custom stringing requires ALL verified configuration, variant & inventory checks
  const canConfigureCustomService =
    !loading &&
    variantSupportsStringing &&
    Boolean(apiData?.serviceAvailable) &&
    racketMaxTension !== null &&
    supportedTensions.length > 0 &&
    serviceChargeInr !== null &&
    inStockStrings.length > 0;

  const effectiveMode: "standard" | "custom" = canConfigureCustomService
    ? requestedMode
    : "standard";

  const selectedString = useMemo(() => {
    if (!canConfigureCustomService || inStockStrings.length === 0) return null;
    return (
      inStockStrings.find((s) => s.slug === selectedStringSlug) ??
      inStockStrings[0] ??
      null
    );
  }, [canConfigureCustomService, inStockStrings, selectedStringSlug]);

  const effectiveTensionLbs = useMemo(() => {
    if (!canConfigureCustomService || supportedTensions.length === 0) {
      return null;
    }
    if (
      tensionSelection.variantKey === variantKey &&
      tensionSelection.lbs !== null &&
      supportedTensions.includes(tensionSelection.lbs)
    ) {
      return tensionSelection.lbs;
    }
    return supportedTensions.includes(24)
      ? 24
      : supportedTensions[0] ?? null;
  }, [
    canConfigureCustomService,
    supportedTensions,
    tensionSelection,
    variantKey,
  ]);

  const selectedStringPriceInr = selectedString
    ? Math.round(selectedString.pricePaise / 100)
    : 0;

  const canPurchaseCustom =
    effectiveMode === "custom" &&
    canConfigureCustomService &&
    selectedString !== null &&
    effectiveTensionLbs !== null &&
    serviceChargeInr !== null;

  const configuredUnitTotalInr = canPurchaseCustom
    ? racketPriceInr + selectedStringPriceInr + (serviceChargeInr ?? 0)
    : racketPriceInr;

  const qtyMultiplier = Math.max(1, quantity);
  const totalPayableInr = configuredUnitTotalInr * qtyMultiplier;

  useEffect(() => {
    onChange({
      mode: effectiveMode,
      canPurchaseCustom,
      selectedString,
      selectedTensionLbs: effectiveTensionLbs,
      serviceChargeInr,
      configuredTotalInr: configuredUnitTotalInr,
    });
  }, [
    effectiveMode,
    canPurchaseCustom,
    selectedString,
    effectiveTensionLbs,
    serviceChargeInr,
    configuredUnitTotalInr,
    onChange,
  ]);

  const factoryState =
    apiData?.factoryStringing ?? product.specs.factoryStringing ?? null;
  const standardDescription =
    factoryState === "unstrung"
      ? "Unstrung factory frame."
      : factoryState === "strung"
      ? "Factory pre-strung configuration."
      : "Standard factory setup.";

  const customSubtext = loading
    ? "Checking availability..."
    : fetchError
    ? "Unable to check availability."
    : !variantSupportsStringing
    ? "Unavailable for selected variant."
    : !apiData?.storeServiceConfigured
    ? "Currently unavailable online."
    : racketMaxTension === null
    ? "Unavailable for this variant."
    : inStockStrings.length === 0
    ? "Compatible strings out of stock."
    : serviceChargeInr === 0
    ? "Free stringing · select string & tension."
    : "Choose string & tension.";

  const unavailableMessage = fetchError
    ? "Could not load stringing service options right now."
    : !variantSupportsStringing
    ? "Select an in-stock racket variant to configure stringing."
    : apiData?.storeServiceConfigured && racketMaxTension === null
    ? "Custom stringing is unavailable for this weight variant."
    : apiData?.storeServiceConfigured &&
      racketMaxTension !== null &&
      inStockStrings.length === 0
    ? "Compatible strings are currently out of stock. Supplied in factory configuration."
    : "Custom stringing is currently unavailable online. Supplied in factory configuration.";

  return (
    <section
      aria-label="Stringing options"
      className="border border-[#111C28]/12 rounded-xl p-3.5 space-y-2.5 bg-[#F7F8FA]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#111C28]/10">
        <h2 className="font-semibold text-[13px] tracking-[-0.01em] text-[#111C28]">
          Stringing options
        </h2>
        <span className="text-[11.5px] font-medium text-[#475569]">
          {selectedColour} · {selectedSize}
        </span>
      </div>

      {/* Two Compact Selection Modes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={effectiveMode === "standard"}
          onClick={() => setRequestedMode("standard")}
          className={`text-left rounded-xl border p-2.5 transition-colors cursor-pointer ${
            effectiveMode === "standard"
              ? "border-[#162332] bg-[#162332] text-white"
              : "border-[#111C28]/15 bg-white text-[#111C28] hover:border-[#111C28]/45"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-semibold text-[12.5px]">Standard racket</span>
            {effectiveMode === "standard" && (
              <Check size={14} aria-hidden="true" />
            )}
          </div>
          <p
            className={`text-[11.5px] mt-0.5 leading-snug ${
              effectiveMode === "standard" ? "text-white/75" : "text-[#475569]"
            }`}
          >
            {standardDescription}
          </p>
        </button>

        <button
          type="button"
          aria-pressed={effectiveMode === "custom"}
          aria-disabled={loading || !canConfigureCustomService}
          disabled={loading || !canConfigureCustomService}
          onClick={() => {
            if (canConfigureCustomService) setRequestedMode("custom");
          }}
          className={`text-left rounded-xl border p-2.5 transition-colors ${
            loading || !canConfigureCustomService
              ? "border-[#111C28]/10 bg-[#F2F4F7] text-[#475569] cursor-not-allowed"
              : effectiveMode === "custom"
              ? "border-[#162332] bg-[#162332] text-white cursor-pointer"
              : "border-[#111C28]/15 bg-white text-[#111C28] hover:border-[#111C28]/45 cursor-pointer"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-semibold text-[12.5px]">
              Custom stringing
            </span>
            {effectiveMode === "custom" ? (
              <Check size={14} aria-hidden="true" />
            ) : !loading && !canConfigureCustomService ? (
              <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-white text-[#475569] border border-[#111C28]/10">
                Unavailable
              </span>
            ) : serviceChargeInr === 0 ? (
              <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                Free
              </span>
            ) : null}
          </div>
          <p
            className={`text-[11.5px] mt-0.5 leading-snug ${
              loading || !canConfigureCustomService
                ? "text-[#475569]"
                : effectiveMode === "custom"
                ? "text-white/75"
                : "text-[#475569]"
            }`}
          >
            {customSubtext}
          </p>
        </button>
      </div>

      {/* Availability Notice when Custom Stringing is Disabled */}
      {!loading && !canConfigureCustomService && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2 rounded-lg bg-white border border-[#111C28]/10 text-[12px]">
          <p className="text-[#475569]">{unavailableMessage}</p>
          {fetchError ? (
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              className="font-semibold text-[#111C28] underline underline-offset-4 cursor-pointer shrink-0"
            >
              Retry
            </button>
          ) : (
            <TransitionLink
              href="/collections/accessories?group=Strings"
              className="inline-flex items-center gap-1 font-semibold text-[#111C28] hover:underline underline-offset-4 shrink-0"
            >
              <span>Shop badminton strings</span>
              <ArrowRight size={12} strokeWidth={2} aria-hidden="true" />
            </TransitionLink>
          )}
        </div>
      )}

      {/* Expanded Custom Stringing Controls (Collapsed cleanly in Standard mode) */}
      {canConfigureCustomService && effectiveMode === "custom" && (
        <div className="space-y-3 pt-1">
          {/* 1. Compatible String Selection Cards */}
          <div className="space-y-1.5">
            <span className="text-[12px] font-semibold text-[#111C28] block">
              Select string
            </span>
            <div className="space-y-1.5">
              {allStrings.map((str) => {
                const isSelected = selectedString?.slug === str.slug;
                const priceInr = Math.round(str.pricePaise / 100);
                const shortPerf = formatShortPerformance(str);
                const staticString = PRODUCTS_BY_SLUG.get(str.slug);

                return (
                  <button
                    key={str.slug}
                    type="button"
                    disabled={!str.inStock}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedStringSlug(str.slug)}
                    className={`w-full text-left rounded-xl border p-2.5 transition-colors flex items-center justify-between gap-3 ${
                      !str.inStock
                        ? "border-[#111C28]/10 bg-[#F2F4F7] opacity-60 cursor-not-allowed"
                        : isSelected
                        ? "border-[#162332] bg-white ring-1 ring-[#162332] cursor-pointer"
                        : "border-[#111C28]/15 bg-white hover:border-[#111C28]/45 cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? "bg-[#162332] border-[#162332] text-white"
                            : "bg-white border-[#111C28]/25 text-transparent"
                        }`}
                      >
                        <Check size={10} strokeWidth={2.5} />
                      </span>

                      <div className="w-10 h-10 rounded-lg bg-[#F2F4F7] border border-[#111C28]/8 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                        {staticString ? (
                          <AccessoryArtwork
                            product={staticString}
                            className="max-h-full max-w-full w-auto h-auto"
                          />
                        ) : str.image ? (
                          <Image
                            src={str.image}
                            unoptimized={/^https?:\/\//i.test(str.image)}
                            alt={`${str.brand} ${str.name}`}
                            width={40}
                            height={40}
                            className="max-h-full max-w-full w-auto h-auto object-contain"
                          />
                        ) : (
                          <span className="text-[10px] font-semibold text-[#475569]">
                            {str.thickness || "10m"}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[12.5px] text-[#111C28]">
                            {str.name}
                          </span>
                          <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-[#F2F4F7] text-[#475569]">
                            {str.brand}
                          </span>
                          {str.thickness && (
                            <span className="text-[11px] font-medium text-[#475569]">
                              {str.thickness}
                            </span>
                          )}
                          <span
                            className={`text-[10.5px] font-medium ${
                              str.inStock
                                ? "text-emerald-700"
                                : "text-[#64748B]"
                            }`}
                          >
                            {str.inStock ? "· In stock" : "· Out of stock"}
                          </span>
                        </div>
                        {shortPerf && (
                          <p className="text-[11.5px] text-[#475569] truncate">
                            {shortPerf}
                          </p>
                        )}
                      </div>
                    </div>

                    <span className="text-[12.5px] font-semibold text-[#111C28] tabular-nums shrink-0">
                      {formatINR(priceInr)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Verified Manufacturer Tension Selection */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[#111C28]">
                Select tension (lbs)
              </span>
              {racketMinTension !== null && racketMaxTension !== null && (
                <span className="text-[11.5px] text-[#475569]">
                  Verified range: {racketMinTension}–{racketMaxTension} lbs
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {supportedTensions.map((lbs) => {
                const isSelected = effectiveTensionLbs === lbs;
                return (
                  <button
                    key={lbs}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setTensionSelection({ variantKey, lbs })}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#162332] text-white border-[#162332] font-semibold"
                        : "bg-white text-[#111C28] border-[#111C28]/18 hover:border-[#111C28]"
                    }`}
                  >
                    {lbs} lbs
                  </button>
                );
              })}
            </div>

            <p className="text-[11.5px] text-[#64748B] leading-snug flex items-start gap-1.5">
              <Info size={12} className="shrink-0 mt-0.5 text-[#64748B]" />
              <span>
                Lower tensions offer easier depth; higher tensions prioritize sharp shuttle control.
              </span>
            </p>
          </div>

          {/* 3. Compact Authoritative Price Summary */}
          {selectedString && serviceChargeInr !== null && (
            <div className="rounded-xl border border-[#111C28]/12 bg-white p-3 space-y-1 text-[12px]">
              <div className="flex justify-between gap-3">
                <span className="text-[#475569]">Racket price</span>
                <span className="text-[#111C28] font-medium tabular-nums">
                  {formatINR(racketPriceInr * qtyMultiplier)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#475569]">
                  String ({selectedString.name})
                </span>
                <span className="text-[#111C28] font-medium tabular-nums">
                  {formatINR(selectedStringPriceInr * qtyMultiplier)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#475569]">Stringing service charge</span>
                <span className="text-[#111C28] font-medium tabular-nums">
                  {serviceChargeInr === 0
                    ? "Free"
                    : formatINR(serviceChargeInr * qtyMultiplier)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#475569]">Selected tension</span>
                <span className="text-[#111C28] font-medium tabular-nums">
                  {effectiveTensionLbs ? `${effectiveTensionLbs} lbs` : "—"}
                </span>
              </div>
              <div className="flex justify-between gap-3 pt-1.5 border-t border-[#111C28]/10 font-semibold text-[13px] text-[#111C28]">
                <span>
                  Total payable{qtyMultiplier > 1 ? ` (×${qtyMultiplier})` : ""}
                </span>
                <span className="tabular-nums">
                  {formatINR(totalPayableInr)}
                </span>
              </div>
            </div>
          )}

          {/* Confirmed Return Policy Notice */}
          <p className="text-[11px] text-[#475569] leading-relaxed">
            Eligible for 7-day return only while unused with factory grip plastic intact.{" "}
            <TransitionLink
              href="/policies/returns"
              className="font-medium text-[#111C28] underline underline-offset-2"
            >
              View returns policy
            </TransitionLink>
          </p>
        </div>
      )}
    </section>
  );
}
