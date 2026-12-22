"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { useMotionContext, getBagItemSignature } from "@/providers/MotionProvider";
import { MOTION } from "@/config/site";
import { formatINR, PRODUCTS } from "@/data/products";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";
import type {
  RevalidatedCartItem,
  RevalidatedCartSummary,
} from "@/lib/server/cart";

const STATIC_BY_SLUG = new Map(PRODUCTS.map((p) => [p.slug, p]));

function buildBagPdpHref(slug: string, colour?: string, size?: string): string {
  const qs = new URLSearchParams();
  if (colour && colour !== "Standard") qs.set("colour", colour);
  if (size && size !== "Standard") qs.set("size", size);
  const str = qs.toString();
  return str ? `/products/${slug}?${str}` : `/products/${slug}`;
}

function getDrawerThumbClass(category?: string): string {
  if (category === "shoes" || category === "bags") {
    return "w-24 h-20";
  }
  if (category === "racquets") {
    return "w-20 h-24";
  }
  return "w-20 h-[88px]";
}

export function CartDrawer() {
  const {
    cartDrawerOpen,
    closeCartDrawer,
    bagItems,
    bagHydrated,
    cartCount,
    updateBagQuantity,
    removeFromBag,
    restoreBagItem,
    acquireScrollLock,
    reducedMotion,
    bagSyncError,
    clearBagSyncError,
  } = useMotionContext();

  const [revalidated, setRevalidated] =
    useState<RevalidatedCartSummary | null>(null);
  const [validating, setValidating] = useState(false);
  const [validateError, setValidateError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [expandedStringing, setExpandedStringing] = useState<
    Record<string, boolean>
  >({});
  const [qtyNotice, setQtyNotice] = useState<string | null>(null);
  const [removedBanner, setRemovedBanner] = useState<{
    item: (typeof bagItems)[number];
    index: number;
    label: string;
  } | null>(null);
  const qtyTimerRef = useRef<number | null>(null);

  const drawerRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  // Revalidate live server pricing, stock & custom stringing whenever drawer is open
  useEffect(() => {
    if (!cartDrawerOpen || !bagHydrated) return;
    if (bagItems.length === 0) {
      const raf = window.requestAnimationFrame(() => {
        setRevalidated(null);
        setValidateError(false);
        setValidating(false);
      });
      return () => window.cancelAnimationFrame(raf);
    }

    const controller = new AbortController();
    const raf = window.requestAnimationFrame(() => {
      setValidating(true);
      setValidateError(false);
    });

    fetch("/api/cart/revalidate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        items: bagItems.map((it) => ({
          slug: it.slug,
          variantId: it.variantId,
          sku: it.sku,
          colour: it.colour,
          size: it.size,
          quantity: it.quantity,
          clientPriceInr: it.price,
          stringing: it.stringing ?? null,
        })),
      }),
    })
      .then(async (res) => {
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as RevalidatedCartSummary;
        if (!controller.signal.aborted) {
          setRevalidated(json);
          setValidateError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setValidateError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setValidating(false);
      });

    return () => {
      window.cancelAnimationFrame(raf);
      controller.abort();
    };
  }, [cartDrawerOpen, bagHydrated, bagItems, retryTick]);

  // Background scroll lock + Escape + Focus trap & restore
  useEffect(() => {
    if (!cartDrawerOpen) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const releaseScrollLock = acquireScrollLock();
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeCartDrawer();
        return;
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      releaseScrollLock();
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener("keydown", onKeyDown);
      prevFocusRef.current?.focus?.();
      prevFocusRef.current = null;
    };
  }, [cartDrawerOpen, acquireScrollLock, closeCartDrawer]);

  const revalidatedByIndex = useMemo(() => {
    const map = new Map<number, RevalidatedCartItem>();
    if (revalidated?.items) {
      for (const item of revalidated.items) {
        map.set(item.index, item);
      }
    }
    return map;
  }, [revalidated]);

  const subtotalInr = revalidated
    ? Math.round(revalidated.itemsSubtotalPaise / 100)
    : bagItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const toggleStringingDetails = useCallback((sig: string) => {
    setExpandedStringing((prev) => ({ ...prev, [sig]: !(prev[sig] ?? true) }));
  }, []);

  const handleDrawerQty = (
    idx: number,
    nextQty: number,
    maxAllowed: number,
    name: string
  ) => {
    setRemovedBanner(null);
    updateBagQuantity(idx, nextQty);
    if (qtyTimerRef.current !== null) window.clearTimeout(qtyTimerRef.current);
    const msg =
      nextQty >= maxAllowed && maxAllowed > 0 && maxAllowed < 20
        ? `Updated ${name} to ${nextQty} (maximum available).`
        : `Updated ${name} quantity to ${nextQty}.`;
    setQtyNotice(msg);
    qtyTimerRef.current = window.setTimeout(() => setQtyNotice(null), 2400);
  };

  const handleDrawerRemove = (
    idx: number,
    item: (typeof bagItems)[number],
    label: string
  ) => {
    setQtyNotice(null);
    setRemovedBanner({ item, index: idx, label });
    removeFromBag(idx);
  };

  const handleDrawerUndo = () => {
    if (!removedBanner) return;
    restoreBagItem(removedBanner.item, removedBanner.index);
    setRemovedBanner(null);
  };

  return (
    <AnimatePresence>
      {cartDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cart-drawer-heading"
          data-lenis-prevent
          className="fixed inset-0 z-[92] flex justify-end overflow-hidden"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.65 }}
            exit={{ opacity: 0 }}
            transition={{
              duration: reducedMotion ? 0.05 : MOTION.durations.micro,
              ease: MOTION.easeMotion,
            }}
            onClick={closeCartDrawer}
            className="fixed inset-0 bg-[#0B131C]"
          />

          {/* Compact Slide-In Drawer */}
          <motion.aside
            ref={drawerRef}
            initial={reducedMotion ? { opacity: 0 } : { x: "100%" }}
            animate={reducedMotion ? { opacity: 1 } : { x: "0%" }}
            exit={reducedMotion ? { opacity: 0 } : { x: "100%" }}
            transition={{
              duration: reducedMotion ? 0.05 : MOTION.durations.cartDrawer,
              ease: MOTION.easeMotion,
            }}
            className="relative z-10 w-full max-w-[440px] h-full max-h-[100dvh] bg-white text-[#111C28] border-l border-[#111C28]/14 shadow-[-20px_0_50px_rgba(11,19,28,0.18)] flex flex-col overflow-hidden"
          >
            {/* Non-Shrinking Header */}
            <div className="shrink-0 px-4 sm:px-5 py-4 border-b border-[#111C28]/10 bg-[#FAFBFD] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2
                  id="cart-drawer-heading"
                  className="text-[18px] font-bold tracking-[-0.02em] text-[#111C28]"
                  style={{
                    fontFamily:
                      'var(--font-inter-tight), "Inter Tight", sans-serif',
                  }}
                >
                  Shopping bag
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#F2F4F7] border border-[#111C28]/10 text-[11.5px] font-semibold text-[#111C28] tabular-nums">
                  {cartCount} {cartCount === 1 ? "item" : "items"}
                </span>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                aria-label="Close shopping bag"
                onClick={closeCartDrawer}
                className="w-9 h-9 rounded-full border border-[#111C28]/15 bg-white text-[#111C28] flex items-center justify-center hover:bg-[#162332] hover:text-white hover:border-[#162332] transition-colors cursor-pointer shrink-0"
              >
                <X size={16} strokeWidth={1.85} />
              </button>
            </div>

            {/* Independently Scrollable Item List */}
            <div
              data-lenis-prevent
              tabIndex={0}
              aria-label="Shopping bag items"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 focus:outline-none"
              style={{
                WebkitOverflowScrolling: "touch",
                touchAction: "pan-y pan-x",
              }}
            >
              {bagSyncError && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] text-amber-950"
                >
                  <span>{bagSyncError}</span>
                  <button
                    type="button"
                    onClick={clearBagSyncError}
                    aria-label="Dismiss bag error"
                    className="p-0.5 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              {validateError && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] text-amber-950"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle size={14} className="shrink-0" />
                    <span>Unable to refresh live prices and stock.</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setRetryTick((t) => t + 1)}
                    className="h-7 px-2.5 rounded-full bg-white border border-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={11} />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {qtyNotice && (
                <div
                  role="status"
                  className="rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] px-3.5 py-2 flex items-center justify-between gap-2 text-[12px] text-[#111C28]"
                >
                  <span>{qtyNotice}</span>
                  <button
                    type="button"
                    onClick={() => setQtyNotice(null)}
                    aria-label="Dismiss quantity notice"
                    className="p-0.5 text-[#475569] hover:text-[#111C28] cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              {removedBanner && (
                <div
                  role="status"
                  className="rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] px-3.5 py-2 flex items-center justify-between gap-2 text-[12px] text-[#111C28]"
                >
                  <span className="truncate">
                    Removed <strong>{removedBanner.label}</strong>.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleDrawerUndo}
                      className="font-semibold text-[#162332] underline underline-offset-2 cursor-pointer"
                    >
                      Undo
                    </button>
                    <button
                      type="button"
                      onClick={() => setRemovedBanner(null)}
                      aria-label="Dismiss removed notice"
                      className="p-0.5 text-[#475569] hover:text-[#111C28] cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              )}

              {!bagHydrated || (validating && !revalidated && bagItems.length > 0) ? (
                <div className="space-y-3 py-2">
                  {[1, 2].map((n) => (
                    <div
                      key={n}
                      className="h-24 rounded-2xl border border-[#111C28]/8 bg-[#F7F8FA] animate-pulse"
                    />
                  ))}
                </div>
              ) : bagItems.length === 0 ? (
                <div className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-6 text-center space-y-3 my-4">
                  <div className="w-11 h-11 rounded-full bg-white border border-[#111C28]/10 mx-auto flex items-center justify-center text-[#162332]">
                    <ShoppingBag size={18} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-[16px] font-bold text-[#111C28]">
                      Your bag is empty
                    </h3>
                    <p className="text-[13px] text-[#475569]">
                      Find the right gear for your next game.
                    </p>
                  </div>
                  <TransitionLink
                    href="/search"
                    onClick={closeCartDrawer}
                    className="h-10 px-5 rounded-xl bg-[#162332] hover:bg-[#0B131C] text-white text-[13px] font-semibold inline-flex items-center justify-center transition-colors"
                  >
                    Explore products
                  </TransitionLink>
                </div>
              ) : (
                <div className="space-y-3">
                  {bagItems.map((item, idx) => {
                    const sig = getBagItemSignature(item);
                    const live = revalidatedByIndex.get(idx);
                    const staticFallback = STATIC_BY_SLUG.get(item.slug);
                    const displayBrand = live?.brand ?? item.brand;
                    const displayName = live?.name ?? item.name;
                    const displayColour = live?.colour ?? item.colour;
                    const displaySize = live?.size ?? item.size;
                    const displayImage = live?.image ?? item.image ?? "";
                    const unitInr = live
                      ? Math.round(live.configuredUnitPricePaise / 100)
                      : item.price;
                    const baseRacketInr = live
                      ? Math.round(live.unitBasePricePaise / 100)
                      : item.racketPrice ?? item.price;
                    const maxAllowedQty = live
                      ? live.maxAllowedQuantity
                      : 20;
                    const canIncrement =
                      live && live.maxAllowedQuantity > 0
                        ? item.quantity < maxAllowedQty
                        : item.quantity < 20;
                    const itemCategory = live?.category ?? item.category ?? staticFallback?.category;
                    const pdpHref = buildBagPdpHref(
                      item.slug,
                      displayColour,
                      displaySize
                    );
                    const thumbClass = getDrawerThumbClass(itemCategory);
                    const isExpanded = expandedStringing[sig] ?? true;

                    return (
                      <article
                        key={sig}
                        className="rounded-2xl border border-[#111C28]/10 bg-white p-3.5 space-y-2.5"
                      >
                        <div className="flex gap-3">
                          <TransitionLink
                            href={pdpHref}
                            onClick={closeCartDrawer}
                            className={`relative ${thumbClass} rounded-xl bg-[#F2F4F7] border border-[#111C28]/[0.07] p-1.5 flex items-center justify-center shrink-0 overflow-hidden`}
                          >
                            {displayImage ? (
                              <Image
                                src={displayImage}
                                unoptimized={/^https?:\/\//i.test(displayImage)}
                                alt={displayName}
                                fill
                                sizes="96px"
                                className="object-contain object-center p-1"
                              />
                            ) : staticFallback ? (
                              <AccessoryArtwork
                                product={staticFallback}
                                className="max-h-full max-w-full"
                              />
                            ) : (
                              <ShoppingBag
                                size={18}
                                className="text-[#475569]"
                              />
                            )}
                          </TransitionLink>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-[11px] font-medium text-[#475569] truncate">
                                  {displayBrand}
                                </p>
                                <TransitionLink
                                  href={pdpHref}
                                  onClick={closeCartDrawer}
                                  className="text-[13.5px] font-semibold text-[#111C28] hover:underline underline-offset-2 line-clamp-1 block"
                                >
                                  {displayName}
                                </TransitionLink>
                              </div>

                              <button
                                type="button"
                                aria-label={`Remove ${displayName} from bag`}
                                onClick={() =>
                                  handleDrawerRemove(idx, item, displayName)
                                }
                                className="p-1.5 rounded-lg text-[#475569] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>

                            <p className="text-[12px] text-[#475569]">
                              {[displayColour, displaySize]
                                .filter((v) => v && v !== "Standard")
                                .join(" · ") || "Standard"}
                            </p>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <div className="h-8 inline-flex items-center border border-[#111C28]/16 rounded-lg bg-[#F7F8FA] px-1.5 gap-1.5">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity for ${displayName}`}
                                  disabled={item.quantity <= 1}
                                  onClick={() =>
                                    handleDrawerQty(
                                      idx,
                                      item.quantity - 1,
                                      maxAllowedQty,
                                      displayName
                                    )
                                  }
                                  className="w-6 h-6 rounded flex items-center justify-center text-[#111C28]/75 hover:bg-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Minus size={12} />
                                </button>
                                <span className="text-[12.5px] font-semibold tabular-nums w-5 text-center text-[#111C28]">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase quantity for ${displayName}`}
                                  disabled={!canIncrement}
                                  onClick={() =>
                                    handleDrawerQty(
                                      idx,
                                      item.quantity + 1,
                                      maxAllowedQty,
                                      displayName
                                    )
                                  }
                                  className="w-6 h-6 rounded flex items-center justify-center text-[#111C28]/75 hover:bg-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Plus size={12} />
                                </button>
                              </div>

                              <div className="text-right">
                                <span className="text-[13.5px] font-bold text-[#111C28] tabular-nums block">
                                  {formatINR(unitInr * item.quantity)}
                                </span>
                                {item.quantity > 1 && (
                                  <span className="text-[10.5px] text-[#64748B] tabular-nums block">
                                    {formatINR(unitInr)} each
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Live Availability / Price Issue */}
                        {live?.issueMessage && (
                          <p
                            role="status"
                            className="text-[11.5px] font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5"
                          >
                            {live.issueMessage}
                          </p>
                        )}

                        {!live?.issueMessage && live?.status === "low_stock" && (
                          <p className="text-[11px] font-medium text-amber-700">
                            Only {live.maxAllowedQuantity} left in stock
                          </p>
                        )}

                        {/* Compact Expandable Custom Stringing Details */}
                        {item.stringing?.mode === "custom" && (
                          <div className="rounded-xl bg-[#F7F8FA] border border-[#111C28]/10 px-3 py-2 text-[11.5px]">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => toggleStringingDetails(sig)}
                              className="w-full flex items-center justify-between gap-2 text-left font-semibold text-[#111C28] cursor-pointer"
                            >
                              <span>Custom stringing</span>
                              {isExpanded ? (
                                <ChevronUp size={13} className="text-[#475569]" />
                              ) : (
                                <ChevronDown size={13} className="text-[#475569]" />
                              )}
                            </button>

                            {isExpanded && (
                              <div className="mt-1.5 pt-1.5 border-t border-[#111C28]/8 space-y-0.5 text-[#475569]">
                                <p className="font-medium text-[#111C28]">
                                  {live?.stringing?.stringName ??
                                    item.stringing.stringName}{" "}
                                  ·{" "}
                                  {live?.stringing?.tensionLbs ??
                                    item.stringing.tensionLbs}{" "}
                                  lbs
                                </p>
                                <div className="flex justify-between gap-2 tabular-nums">
                                  <span>
                                    String:{" "}
                                    {formatINR(
                                      live
                                        ? Math.round(live.stringPricePaise / 100)
                                        : item.stringing.stringPrice ?? 0
                                    )}
                                  </span>
                                  <span>
                                    Service:{" "}
                                    {(live
                                      ? Math.round(live.serviceChargePaise / 100)
                                      : item.stringing.serviceCharge ?? 0) === 0
                                      ? "Free"
                                      : formatINR(
                                          live
                                            ? Math.round(
                                                live.serviceChargePaise / 100
                                              )
                                            : item.stringing.serviceCharge ?? 0
                                        )}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#64748B] tabular-nums">
                                  Racket: {formatINR(baseRacketInr)} · Unit:{" "}
                                  {formatINR(unitInr)}
                                </p>
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Fixed Footer */}
            {bagItems.length > 0 && (
              <div className="shrink-0 border-t border-[#111C28]/10 bg-white p-4 sm:p-5 space-y-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[14px] font-semibold text-[#111C28] flex items-center gap-1.5">
                      <span>Subtotal</span>
                      {validating && (
                        <Loader2
                          size={12}
                          className="animate-spin text-[#475569]"
                        />
                      )}
                    </span>
                    <span className="text-[18px] font-bold text-[#111C28] tabular-nums">
                      {formatINR(subtotalInr)}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#64748B]">
                    Inclusive of GST. Shipping and coupons finalized on next step.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <TransitionLink
                    href="/cart"
                    onClick={closeCartDrawer}
                    className="h-11 px-4 rounded-xl border border-[#111C28]/20 bg-[#F7F8FA] hover:border-[#111C28] hover:bg-white text-[13px] font-semibold text-[#111C28] inline-flex items-center justify-center transition-colors"
                  >
                    View bag
                  </TransitionLink>

                  <TransitionLink
                    href="/checkout"
                    onClick={closeCartDrawer}
                    className="h-11 px-4 rounded-xl bg-[#162332] hover:bg-[#0B131C] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Proceed to checkout</span>
                    <ArrowRight size={14} />
                  </TransitionLink>
                </div>

                <button
                  type="button"
                  onClick={closeCartDrawer}
                  className="w-full text-center text-[12px] font-medium text-[#475569] hover:text-[#111C28] py-1 cursor-pointer transition-colors"
                >
                  Continue shopping
                </button>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
