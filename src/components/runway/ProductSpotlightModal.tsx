"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Check,
  GitCompareArrows,
  ImageOff,
  Loader2,
  Minus,
  Plus,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { MOTION } from "@/config/site";
import { formatINR } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import {
  resolveRunwayImage,
  RunwayProductItem,
} from "@/components/runway/runwayData";
import {
  AssetBounds,
  AssetLoadStatus,
  getCachedAssetStatus,
  loadAndMeasureAsset,
} from "@/components/runway/runwayAssets";

interface ProductSpotlightModalProps {
  item: RunwayProductItem | null;
  sourceRect: DOMRect | null;
  initialColourIdx: number;
  initialSize: string;
  onClose: () => void;
  onColourChange: (colourIdx: number) => void;
  onSizeChange: (size: string) => void;
  onAddSuccess: (message: string) => void;
  onOpenKit: () => void;
}

export function ProductSpotlightModal({
  item,
  sourceRect,
  initialColourIdx,
  initialSize,
  onClose,
  onColourChange,
  onSizeChange,
  onAddSuccess,
  onOpenKit,
}: ProductSpotlightModalProps) {
  const { reducedMotion, addToBag, isCompared, toggleCompare, acquireScrollLock } =
    useMotionContext();
  const [activeHotspotId, setActiveHotspotId] = useState<string>("");
  const [zoomed, setZoomed] = useState(false);
  const [showBack, setShowBack] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [addedState, setAddedState] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [assetByUrl, setAssetByUrl] = useState<
    Record<string, { status: AssetLoadStatus; bounds: AssetBounds | null }>
  >({});

  const resolvedPreview = useMemo(() => {
    if (!item) return { front: "", back: "" };
    return resolveRunwayImage(item.product, initialColourIdx);
  }, [item, initialColourIdx]);
  const activePreviewUrl = showBack
    ? resolvedPreview.back
    : resolvedPreview.front || item?.displayImage || "";

  useEffect(() => {
    if (!activePreviewUrl) return;
    const cached = getCachedAssetStatus(activePreviewUrl);
    if (cached.status !== "loading") return;
    let cancelled = false;
    void loadAndMeasureAsset(activePreviewUrl).then((bounds) => {
      if (cancelled) return;
      setAssetByUrl((prev) => ({
        ...prev,
        [activePreviewUrl]: { status: bounds ? "ready" : "error", bounds },
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [activePreviewUrl]);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!item) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const releaseScrollLock = acquireScrollLock();

    const raf = requestAnimationFrame(() => {
      setActiveHotspotId(item.hotspots[0]?.id ?? "");
      setZoomed(false);
      setShowBack(false);
      setQuantity(1);
      setAddedState(false);
      setValidationError("");
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      releaseScrollLock();
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      prevFocused?.focus?.();
    };
  }, [item, acquireScrollLock]);

  const flipInitial = useMemo(() => {
    if (reducedMotion || !sourceRect || typeof window === "undefined") {
      return { opacity: 0, scale: 0.94, x: 0, y: 16 };
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const deltaX = sourceRect.left + sourceRect.width / 2 - vw / 2;
    const deltaY = sourceRect.top + sourceRect.height / 2 - vh / 2;
    const startScale = Math.max(0.32, Math.min(0.85, sourceRect.width / Math.min(vw * 0.9, 1080)));
    return { opacity: 0.25, scale: startScale, x: deltaX, y: deltaY };
  }, [reducedMotion, sourceRect]);

  if (!item) {
    return <AnimatePresence />;
  }

  const { product, hotspots } = item;
  const activeColour = product.colours[initialColourIdx] ?? product.colours[0];
  const resolved = resolveRunwayImage(product, initialColourIdx);
  const activeImage = showBack ? resolved.back : resolved.front || item.displayImage;
  const activeHotspot =
    hotspots.find((h) => h.id === activeHotspotId) ?? hotspots[0];
  const selectedSizeObj =
    product.sizes.find((s) => s.label === initialSize) ?? product.sizes[0];
  const isDraftPreview = product.badges.includes("PREVIEW · DRAFT");
  const isShowcaseOnly = product.badges.includes("IN-STORE ONLY");
  const isVariantAvailable =
    !isDraftPreview &&
    !isShowcaseOnly &&
    product.inStock &&
    (selectedSizeObj ? selectedSizeObj.inStock : true);

  const handleAdd = () => {
    if (isShowcaseOnly) {
      setValidationError("This item is currently available in-store only.");
      return;
    }
    if (isDraftPreview) {
      setValidationError("Draft preview items are not purchasable.");
      return;
    }
    if (!selectedSizeObj || !selectedSizeObj.inStock) {
      setValidationError("Please select an available variant.");
      return;
    }
    setValidationError("");
    addToBag({
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      price: product.price,
      image: resolved.front || item.displayImage,
      size: selectedSizeObj.label,
      colour: activeColour?.name ?? "Standard",
      quantity,
    });
    setAddedState(true);
    onAddSuccess(`Added ${product.name} (${selectedSizeObj.label}) to Your Court Kit`);
    window.setTimeout(() => setAddedState(false), 1800);
  };

  const cachedPreview = getCachedAssetStatus(activePreviewUrl);
  const previewState = activePreviewUrl
    ? cachedPreview.status !== "loading"
      ? cachedPreview
      : assetByUrl[activePreviewUrl] ?? { status: "loading" as const, bounds: null }
    : { status: "error" as const, bounds: null };
  const previewOffsetX = previewState.bounds
    ? +(Math.max(-10, Math.min(10, -previewState.bounds.offsetX * 100))).toFixed(2)
    : 0;
  const previewOffsetY = previewState.bounds
    ? +(Math.max(-10, Math.min(10, -previewState.bounds.offsetY * 100))).toFixed(2)
    : 0;

  return (
    <AnimatePresence>
      {item && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`View Product: ${product.name}`}
          className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-6 lg:p-10"
        >
          {/* Dimmed backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{
              duration: reducedMotion ? 0.05 : 0.35,
              ease: MOTION.easeMotion,
            }}
            onClick={onClose}
            className="fixed inset-0 bg-black/88 backdrop-blur-sm"
          />

          {/* FLIP-animated modal container */}
          <motion.div
            initial={flipInitial}
            animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.94, y: 18 }
            }
            transition={{
              duration: reducedMotion ? 0.05 : 0.55,
              ease: MOTION.easeMotion,
            }}
            className="relative z-10 w-full max-w-[1120px] max-h-[92vh] rounded-[28px] bg-[#08090C] text-white border border-white/20 overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-[0_32px_96px_rgba(0,0,0,0.85)]"
          >
            {/* Left Stage: Interactive Product + Zoom + Numbered Hotspots */}
            <div className="lg:col-span-7 relative min-h-[340px] sm:min-h-[440px] lg:min-h-[620px] bg-gradient-to-b from-[#13151B] via-[#090A0D] to-[#050608] border-b lg:border-b-0 lg:border-r border-white/15 flex flex-col justify-between p-5 sm:p-7 overflow-hidden">
              {/* Subtle spotlight cone */}
              <div
                aria-hidden="true"
                className="absolute inset-0 studio-spotlight-cone pointer-events-none"
              />

              {/* Top controls inside stage */}
              <div className="relative z-20 flex items-center justify-between gap-3">
                <span className="type-label text-white/65">
                  VIEW PRODUCT · INTERACTIVE HOTSPOTS
                </span>
                <div className="flex items-center gap-2">
                  {resolved.back && resolved.back !== resolved.front && (
                    <button
                      type="button"
                      onClick={() => setShowBack((prev) => !prev)}
                      className="px-3 py-1.5 rounded-full border border-white/25 bg-black/60 text-white hover:bg-white hover:text-black transition-colors inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em]"
                    >
                      <RotateCw size={12} />
                      <span>{showBack ? "Front" : "Back"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setZoomed((prev) => !prev)}
                    aria-label={zoomed ? "Reset zoom" : "Zoom product"}
                    className="px-3 py-1.5 rounded-full border border-white/25 bg-black/60 text-white hover:bg-white hover:text-black transition-colors inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em]"
                  >
                    {zoomed ? <ZoomOut size={13} /> : <ZoomIn size={13} />}
                    <span>{zoomed ? "1.0×" : "Zoom"}</span>
                  </button>
                </div>
              </div>

              {/* Center Interactive Image & Hotspot Pins */}
              <div className="relative z-10 flex-1 flex items-center justify-center my-3 overflow-hidden">
                <div
                  className="relative w-full max-w-[420px] h-[260px] sm:h-[360px] lg:h-[430px] flex items-center justify-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    transform: zoomed
                      ? "scale(1.35)"
                      : `translate(${previewOffsetX}%, ${previewOffsetY}%) scale(1)`,
                  }}
                >
                  {previewState.status === "error" || !activeImage ? (
                    <div className="w-64 h-64 rounded-2xl border border-white/15 bg-white/[0.04] flex flex-col items-center justify-center gap-2 text-center p-5 text-white/75">
                      <ImageOff size={28} className="opacity-65" />
                      <span className="text-xs font-semibold uppercase tracking-[0.12em]">
                        {product.brand}
                      </span>
                      <span className="text-sm font-medium">{product.name}</span>
                      <span className="text-xs text-white/50">
                        Preview image unavailable
                      </span>
                    </div>
                  ) : (
                    <>
                      {previewState.status === "loading" && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <Loader2 size={26} className="animate-spin text-white/60" />
                        </div>
                      )}
                      <Image
                        key={`${product.slug}:${initialColourIdx}:${activeImage}`}
                        src={activeImage}
                        unoptimized={/^https?:\/\//i.test(activeImage)}
                        alt={product.name}
                        width={520}
                        height={520}
                        sizes="(max-width: 640px) 320px, 420px"
                        quality={88}
                        loading="eager"
                        onClick={() => setZoomed((prev) => !prev)}
                        onError={() => {
                          setAssetByUrl((prev) => ({
                            ...prev,
                            [activeImage]: { status: "error", bounds: null },
                          }));
                        }}
                        className={`max-h-[92%] max-w-[92%] w-auto h-auto object-contain cursor-zoom-in drop-shadow-[0_24px_34px_rgba(0,0,0,0.9)] select-none transition-opacity duration-200 ${
                          previewState.status === "loading" ? "opacity-0" : "opacity-100"
                        }`}
                      />
                    </>
                  )}

                  {/* Numbered Interactive Hotspots */}
                  {!zoomed &&
                    hotspots.map((spot) => {
                      const isActive = spot.id === activeHotspot?.id;
                      return (
                        <button
                          key={spot.id}
                          type="button"
                          onClick={() => setActiveHotspotId(spot.id)}
                          onMouseEnter={() => setActiveHotspotId(spot.id)}
                          aria-label={`Hotspot ${spot.number}: ${spot.label}`}
                          aria-pressed={isActive}
                          style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full font-mono text-[10px] font-semibold flex items-center justify-center transition-all duration-300 ${
                            isActive
                              ? "bg-white text-black scale-110 ring-4 ring-white/25 shadow-lg"
                              : "bg-black/80 text-white border border-white/50 hover:bg-white hover:text-black"
                          }`}
                        >
                          {spot.number}
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Bottom Hotspot Callout Strip */}
              {activeHotspot && (
                <div className="relative z-20 rounded-2xl border border-white/15 bg-black/75 backdrop-blur-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-white text-black font-semibold">
                        {activeHotspot.number}
                      </span>
                      <span className="font-semibold text-sm text-white">
                        {activeHotspot.label}
                      </span>
                    </div>
                    <p className="text-xs text-white/75">{activeHotspot.detail}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {hotspots.map((spot) => (
                      <button
                        key={spot.id}
                        type="button"
                        onClick={() => setActiveHotspotId(spot.id)}
                        className={`px-2 py-1 rounded-md font-mono text-[10px] transition-colors ${
                          spot.id === activeHotspot.id
                            ? "bg-white text-black font-semibold"
                            : "bg-white/10 text-white/70 hover:bg-white/20"
                        }`}
                      >
                        {spot.number}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Panel: Product Details + Pickers */}
            <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between overflow-y-auto max-h-[55vh] lg:max-h-[92vh]">
              <div className="flex flex-col gap-5">
                <div className="flex items-start justify-between gap-4 border-b border-white/15 pb-4">
                  <div>
                    <span className="type-label text-white/55 block mb-1">
                      PRODUCT DETAILS · {product.brand.toUpperCase()}
                    </span>
                    <h3 className="type-heading text-[24px] sm:text-[28px] text-white leading-tight">
                      {product.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close View Product"
                    className="w-10 h-10 rounded-full border border-white/25 flex items-center justify-center text-white hover:bg-white hover:text-black transition-colors shrink-0"
                  >
                    <X size={18} strokeWidth={1.75} />
                  </button>
                </div>

                {/* Price & Stock */}
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-2xl font-semibold text-white">
                      {formatINR(product.price)}
                    </span>
                    {product.compareAtPrice && (
                      <span className="font-mono text-sm text-white/45 line-through">
                        {formatINR(product.compareAtPrice)}
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono text-[11px] uppercase tracking-[0.14em] px-2.5 py-1 rounded-full border ${
                      isVariantAvailable
                        ? "border-emerald-400/40 text-emerald-300 bg-emerald-500/10"
                        : "border-red-400/40 text-red-300 bg-red-500/10"
                    }`}
                  >
                    {isVariantAvailable ? "In Stock" : "Unavailable"}
                  </span>
                </div>

                {/* Colour Variants */}
                {product.colours.length > 0 && (
                  <div>
                    <span className="type-label text-white/60 block mb-2.5">
                      Variant · {activeColour?.name}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {product.colours.map((c, idx) => {
                        const selected = idx === initialColourIdx;
                        return (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() => {
                              setZoomed(false);
                              setShowBack(false);
                              onColourChange(idx);
                            }}
                            className={`px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-2 transition-colors ${
                              selected
                                ? "border-white bg-white text-black font-medium"
                                : "border-white/25 text-white/80 hover:border-white/60"
                            }`}
                          >
                            <span
                              className="w-3 h-3 rounded-full border border-white/30"
                              style={{ backgroundColor: c.hex }}
                            />
                            <span>{c.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Size / Grip / Spec Option Picker */}
                {product.sizes.length > 0 && (
                  <div>
                    <span className="type-label text-white/60 block mb-2.5">
                      {item.categoryId === "rackets"
                        ? "Weight / Grip Size"
                        : item.categoryId === "footwear"
                        ? "Shoe Size (UK)"
                        : "Specification"}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {product.sizes.map((s) => {
                        const selected = s.label === selectedSizeObj?.label;
                        return (
                          <button
                            key={s.label}
                            type="button"
                            disabled={!s.inStock}
                            onClick={() => {
                              setValidationError("");
                              onSizeChange(s.label);
                            }}
                            className={`px-3.5 py-2 rounded-full border font-mono text-xs transition-colors ${
                              !s.inStock
                                ? "border-white/10 text-white/30 line-through cursor-not-allowed"
                                : selected
                                ? "border-white bg-white text-black font-semibold"
                                : "border-white/25 text-white/85 hover:border-white"
                            }`}
                          >
                            {s.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Technical Specs Table */}
                <div className="rounded-2xl border border-white/15 bg-white/[0.03] p-4 grid grid-cols-2 gap-3">
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50 block">
                      Weight / Spec
                    </span>
                    <span className="text-xs font-medium text-white mt-0.5 block">
                      {product.specs.weight}
                    </span>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50 block">
                      Profile
                    </span>
                    <span className="text-xs font-medium text-white mt-0.5 block">
                      {product.specs.balance}
                    </span>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50 block">
                      Construction
                    </span>
                    <span className="text-xs font-medium text-white mt-0.5 block">
                      {product.specs.flex}
                    </span>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50 block">
                      Player Tier
                    </span>
                    <span className="text-xs font-medium text-white mt-0.5 block">
                      {product.specs.level}
                      {product.specs.playStyle ? ` · ${product.specs.playStyle}` : ""}
                    </span>
                  </div>
                </div>

                {validationError && (
                  <p className="text-xs text-red-400 font-mono">
                    {validationError}
                  </p>
                )}
              </div>

              {/* Bottom Action Bar */}
              <div className="pt-5 mt-5 border-t border-white/15 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <div className="inline-flex items-center border border-white/25 rounded-full h-11 px-1">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="w-8 h-8 flex items-center justify-center text-white/80 hover:text-white"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="font-mono text-xs px-2.5">{quantity}</span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() => setQuantity((q) => q + 1)}
                      className="w-8 h-8 flex items-center justify-center text-white/80 hover:text-white"
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!isVariantAvailable}
                    onClick={handleAdd}
                    className="flex-1 h-11 rounded-full bg-white text-black font-mono text-xs uppercase tracking-[0.14em] font-semibold hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
                  >
                    {addedState ? (
                      <>
                        <Check size={15} />
                        <span>Added to Court Kit</span>
                      </>
                    ) : isShowcaseOnly ? (
                      <span>In-Store Only</span>
                    ) : isDraftPreview ? (
                      <span>Preview Only</span>
                    ) : (
                      <span>Add to Court Kit</span>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <TransitionLink
                    href={`/products/${product.slug}`}
                    onClick={onClose}
                    className="type-label text-white/70 hover:text-white inline-flex items-center gap-1.5"
                  >
                    <span>Full Spec Page</span>
                    <ArrowRight size={13} />
                  </TransitionLink>

                  <button
                    type="button"
                    aria-pressed={isCompared(product.slug)}
                    onClick={() => toggleCompare(product.slug)}
                    className={`h-7 px-3 rounded-full border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isCompared(product.slug)
                        ? "border-white bg-white text-black"
                        : "border-white/25 text-white/80 hover:border-white hover:text-white"
                    }`}
                  >
                    <GitCompareArrows size={12} />
                    <span>
                      {isCompared(product.slug) ? "Added to compare" : "Compare"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenKit();
                    }}
                    className="type-label text-white/70 hover:text-white underline underline-offset-4"
                  >
                    Open Your Court Kit
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
