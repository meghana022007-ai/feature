"use client";

import React, { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { PRODUCTS, formatINR } from "@/data/products";
import type { BagItemInput } from "@/providers/MotionProvider";
import type { CatalogStringOption as StringingOptionProduct } from "@/lib/server/stringing";

interface StringingApiResponse {
  serviceAvailable: boolean;
  serviceChargePaise: number | null;
  racketMinTensionLbs?: number | null;
  racketMaxTensionLbs: number | null;
  tensionOptionsLbs: number[];
  strings: StringingOptionProduct[];
}

export function CartStringingEditor({
  item,
  onSave,
  onCancel,
}: {
  item: BagItemInput;
  onSave: (updated: BagItemInput) => void;
  onCancel: () => void;
}) {
  const [loading, setLoading] = useState(true);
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
    let active = true;
    const params = new URLSearchParams({ slug: item.slug });
    if (item.size && item.size !== "Standard") {
      params.set("size", item.size);
    }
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
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [item.slug, item.size]);

  const staticFallback = PRODUCTS.find((p) => p.slug === item.slug);
  const baseRacketPrice =
    item.racketPrice ??
    staticFallback?.price ??
    Math.max(
      0,
      item.price -
        (item.stringing?.stringPrice ?? 0) -
        (item.stringing?.serviceCharge ?? 0)
    );

  const selectedString =
    apiData?.strings.find((s) => s.slug === stringSlug && s.inStock) ?? null;
  const serviceChargeInr =
    typeof apiData?.serviceChargePaise === "number"
      ? Math.round(apiData.serviceChargePaise / 100)
      : null;

  const canSaveCustom =
    Boolean(apiData?.serviceAvailable) &&
    selectedString !== null &&
    serviceChargeInr !== null &&
    (apiData?.tensionOptionsLbs ?? []).includes(tensionLbs) &&
    selectedString.availableOnline >= item.quantity;

  const nextUnitPrice =
    mode === "custom" && canSaveCustom && selectedString && serviceChargeInr !== null
      ? baseRacketPrice +
        Math.round(selectedString.pricePaise / 100) +
        serviceChargeInr
      : baseRacketPrice;

  const handleSave = () => {
    if (mode === "standard") {
      onSave({
        ...item,
        price: baseRacketPrice,
        racketPrice: baseRacketPrice,
        stringing: undefined,
      });
      return;
    }
    if (!canSaveCustom || !selectedString || serviceChargeInr === null) return;
    onSave({
      ...item,
      price: nextUnitPrice,
      racketPrice: baseRacketPrice,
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
  };

  return (
    <div className="mt-3 rounded-xl border border-[#111C28]/15 bg-[#F7F8FA] p-3.5 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-[#111C28]">
          Edit stringing configuration
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close stringing editor"
          className="text-[#475569] hover:text-[#111C28] p-1 cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-[#475569] py-2">
          <Loader2 size={14} className="animate-spin" />
          <span>Loading stringing options...</span>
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
              Standard racket ({formatINR(baseRacketPrice)})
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
                      disabled={!s.inStock || s.availableOnline < item.quantity}
                    >
                      {s.name} ({s.thickness}) —{" "}
                      {formatINR(Math.round(s.pricePaise / 100))}
                      {!s.inStock
                        ? " (Out of stock)"
                        : s.availableOnline < item.quantity
                        ? ` (Only ${s.availableOnline} left)`
                        : ""}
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

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[12px] font-medium text-[#111C28] tabular-nums">
              Updated unit price: <strong>{formatINR(nextUnitPrice)}</strong>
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
                disabled={mode === "custom" && !canSaveCustom}
                onClick={handleSave}
                className="h-8 px-4 rounded-full bg-[#162332] text-white text-[11.5px] font-semibold disabled:opacity-45 cursor-pointer"
              >
                Save configuration
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
