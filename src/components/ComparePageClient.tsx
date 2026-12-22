"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Check,
  GitCompareArrows,
  Plus,
  Search,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { formatINR, PRODUCTS } from "@/data/products";
import { type FilterableProduct } from "@/lib/collectionFilter";
import {
  getFriendlyAvailabilityLabel,
  MAX_COMPARE_ITEMS,
  parseCompareItemsQueryParam,
  resolveProductThumbnail,
} from "@/lib/compareSpecs";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { ComparisonMatrix } from "@/components/ComparisonMatrix";

export function ComparePageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawItemsParam = searchParams.get("items");
  const addParam = searchParams.get("add");
  const hasUrlItems = rawItemsParam !== null;

  const {
    compareSlugs,
    compareCatalogList,
    compareCatalogStatus,
    addToCompare,
    removeFromCompare,
    clearCompare,
    ensureCompareCatalog,
    acquireScrollLock,
  } = useMotionContext();

  const [highlightDiffs, setHighlightDiffs] = useState(true);
  const [copiedShare, setCopiedShare] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(() => addParam === "1");
  const [pickerQuery, setPickerQuery] = useState("");
  const [limitAlert, setLimitAlert] = useState<string | null>(null);
  const pickerInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void ensureCompareCatalog();
  }, [ensureCompareCatalog]);

  // Keep shareable URL synchronized when landing on /compare without ?items=... while local tray has items
  useEffect(() => {
    if (hasUrlItems || compareSlugs.length === 0) return;
    router.replace(
      `/compare?items=${encodeURIComponent(compareSlugs.join(","))}`,
      { scroll: false }
    );
  }, [compareSlugs, hasUrlItems, router]);

  useEffect(() => {
    if (!pickerOpen) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const releaseLock = acquireScrollLock();

    const raf = window.requestAnimationFrame(() => {
      pickerInputRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      releaseLock();
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      prevFocused?.focus?.();
    };
  }, [pickerOpen, acquireScrollLock]);

  const urlSlugs = useMemo(
    () => parseCompareItemsQueryParam(rawItemsParam),
    [rawItemsParam]
  );

  const activeSlugs = hasUrlItems ? urlSlugs : compareSlugs;

  const catalogBySlug = useMemo(
    () => new Map(compareCatalogList.map((p) => [p.slug, p])),
    [compareCatalogList]
  );

  const activeItems = useMemo(
    () =>
      activeSlugs
        .map((s) => catalogBySlug.get(s))
        .filter((p): p is FilterableProduct => Boolean(p)),
    [activeSlugs, catalogBySlug]
  );

  const unavailableSlugs = useMemo(() => {
    if (compareCatalogStatus !== "ready") return [];
    return activeSlugs.filter((s) => !catalogBySlug.has(s));
  }, [activeSlugs, catalogBySlug, compareCatalogStatus]);

  const updateUrlSlugs = (nextSlugs: string[]) => {
    if (nextSlugs.length === 0) {
      router.replace("/compare", { scroll: false });
      return;
    }
    router.replace(
      `/compare?items=${encodeURIComponent(nextSlugs.join(","))}`,
      { scroll: false }
    );
  };

  const handleRemoveSlug = (slug: string) => {
    setLimitAlert(null);
    const next = activeSlugs.filter((s) => s !== slug);
    removeFromCompare(slug);
    updateUrlSlugs(next);
  };

  const handleClearAll = () => {
    setLimitAlert(null);
    clearCompare();
    router.replace("/compare", { scroll: false });
  };

  const handleAddSlug = (slug: string) => {
    if (activeSlugs.includes(slug)) return;
    if (activeSlugs.length >= MAX_COMPARE_ITEMS) {
      setLimitAlert(
        `Compare limit reached (${MAX_COMPARE_ITEMS} of ${MAX_COMPARE_ITEMS} products). Remove an item to add another.`
      );
      return;
    }
    setLimitAlert(null);
    const next = [...activeSlugs, slug];
    addToCompare(slug);
    updateUrlSlugs(next);
    setPickerOpen(false);
    setPickerQuery("");
  };

  const handleShare = async () => {
    if (typeof window === "undefined" || activeSlugs.length === 0) return;
    const validSlugs = activeItems.map((i) => i.slug);
    const shareList = validSlugs.length > 0 ? validSlugs : activeSlugs;
    const shareUrl = `${window.location.origin}/compare?items=${encodeURIComponent(
      shareList.join(",")
    )}`;
    try {
      await navigator.clipboard?.writeText(shareUrl);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Fallback: update URL bar cleanly so customer can copy from address bar
      router.replace(
        `/compare?items=${encodeURIComponent(shareList.join(","))}`,
        { scroll: false }
      );
    }
  };

  const pickerCandidates = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return compareCatalogList
      .filter((p) => !activeSlugs.includes(p.slug))
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.series.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      })
      .slice(0, 18);
  }, [activeSlugs, compareCatalogList, pickerQuery]);

  const rawParamCount = rawItemsParam
    ? rawItemsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean).length
    : 0;
  const trimmedOverLimitOrDupes =
    hasUrlItems && rawParamCount > urlSlugs.length;

  return (
    <div
      data-theme="light"
      className="min-h-screen bg-white text-[#111C28] pt-[96px] pb-12 lg:pb-16"
    >
      <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 pt-[56px] sm:pt-[52px] md:pt-[44px] lg:pt-[48px] space-y-6">
        {/* Breadcrumb + Page Header */}
        <div className="border-b border-[#111C28]/10 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <nav
              aria-label="Breadcrumb"
              className="text-[12px] text-[#475569] mb-2 flex items-center gap-1.5"
            >
              <TransitionLink
                href="/"
                className="hover:text-[#111C28] transition-colors"
              >
                Home
              </TransitionLink>
              <span aria-hidden="true">/</span>
              <span className="text-[#111C28] font-medium">Compare</span>
            </nav>

            <h1
              className="text-[28px] sm:text-[36px] font-bold tracking-[-0.03em] leading-[1.08] text-[#111C28]"
              style={{
                fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
              }}
            >
              Compare products
            </h1>

            <p className="text-[13.5px] sm:text-[14.5px] text-[#475569] mt-2 leading-relaxed">
              {activeSlugs.length} of {MAX_COMPARE_ITEMS} products selected
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeSlugs.length >= 2 && (
              <button
                type="button"
                aria-pressed={highlightDiffs}
                onClick={() => setHighlightDiffs((v) => !v)}
                className={`h-10 px-4 rounded-full border text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  highlightDiffs
                    ? "bg-[#162332] text-white border-[#162332]"
                    : "bg-white text-[#475569] border-[#111C28]/20 hover:border-[#111C28] hover:text-[#111C28]"
                }`}
              >
                {highlightDiffs ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Sparkles size={14} aria-hidden="true" />
                )}
                <span>Highlight differences</span>
              </button>
            )}

            {activeSlugs.length < MAX_COMPARE_ITEMS && (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="h-10 px-4 rounded-full border border-[#111C28]/20 bg-white text-[#111C28] hover:border-[#111C28] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add product</span>
              </button>
            )}

            {activeSlugs.length > 0 && (
              <button
                type="button"
                onClick={handleShare}
                className="h-10 px-4 rounded-full border border-[#111C28]/20 bg-white text-[#111C28] hover:border-[#111C28] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedShare ? (
                  <>
                    <Check size={14} aria-hidden="true" />
                    <span>Link copied</span>
                  </>
                ) : (
                  <>
                    <Share2 size={14} aria-hidden="true" />
                    <span>Share comparison</span>
                  </>
                )}
              </button>
            )}

            {activeSlugs.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="h-10 px-4 rounded-full border border-[#111C28]/15 bg-white text-[#475569] hover:text-[#111C28] hover:border-[#111C28] text-[12.5px] font-medium transition-colors cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        {/* Notices */}
        {limitAlert && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center justify-between gap-3 text-[12.5px] text-amber-950"
          >
            <span>{limitAlert}</span>
            <button
              type="button"
              onClick={() => setLimitAlert(null)}
              aria-label="Dismiss notice"
              className="p-1 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {trimmedOverLimitOrDupes && (
          <div
            role="status"
            className="rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] px-4 py-3 flex items-center gap-2 text-[12.5px] text-[#475569]"
          >
            <AlertCircle size={15} className="text-[#162332] shrink-0" />
            <span>
              Comparison links support up to {MAX_COMPARE_ITEMS} unique
              products. Duplicate or extra items were trimmed cleanly.
            </span>
          </div>
        )}

        {unavailableSlugs.length > 0 && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center gap-2 text-[12.5px] text-amber-950"
          >
            <AlertCircle size={15} className="shrink-0" />
            <span>
              {unavailableSlugs.length === 1
                ? "One product in this comparison is no longer available in the catalogue."
                : `${unavailableSlugs.length} products in this comparison are no longer available in the catalogue.`}
            </span>
          </div>
        )}

        {/* Matrix vs Empty State */}
        {activeSlugs.length === 0 ? (
          <div className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-8 sm:p-14 text-center space-y-5">
            <div className="w-12 h-12 rounded-full bg-white border border-[#111C28]/12 flex items-center justify-center mx-auto text-[#111C28]">
              <GitCompareArrows size={20} strokeWidth={1.65} aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h2
                className="text-[20px] sm:text-[24px] font-bold tracking-[-0.02em] text-[#111C28]"
                style={{
                  fontFamily:
                    'var(--font-inter-tight), "Inter Tight", sans-serif',
                }}
              >
                No products selected for comparison
              </h2>
              <p className="text-[13.5px] sm:text-[14.5px] text-[#475569] max-w-md mx-auto leading-relaxed">
                Select up to {MAX_COMPARE_ITEMS} badminton rackets, shoes, kit
                bags or accessories to compare specifications side by side.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="h-11 px-6 rounded-full bg-[#162332] text-white hover:bg-[#0B131C] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus size={15} />
                <span>Add product to compare</span>
              </button>
              <TransitionLink
                href="/collections/racquets"
                className="h-11 px-6 rounded-full border border-[#111C28]/20 bg-white text-[#111C28] hover:border-[#111C28] text-[13px] font-semibold inline-flex items-center transition-colors"
              >
                Browse rackets
              </TransitionLink>
              <TransitionLink
                href="/search"
                className="h-11 px-6 rounded-full border border-[#111C28]/20 bg-white text-[#111C28] hover:border-[#111C28] text-[13px] font-semibold inline-flex items-center transition-colors"
              >
                Explore catalogue
              </TransitionLink>
            </div>
          </div>
        ) : (
          <ComparisonMatrix
            compareSlugs={activeSlugs}
            items={activeItems}
            unavailableSlugs={unavailableSlugs}
            catalogProducts={
              process.env.NEXT_PUBLIC_GITHUB_PAGES === "true" ? PRODUCTS : []
            }
            catalogStatus={compareCatalogStatus}
            onRetryCatalog={() => {
              void ensureCompareCatalog(true);
            }}
            onRemove={handleRemoveSlug}
            highlightDiffs={highlightDiffs}
            variant="page"
          />
        )}
      </div>

      {/* Add Another Product Modal */}
      {pickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="compare-picker-heading"
          className="fixed inset-0 z-[96] flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={() => setPickerOpen(false)}
            className="fixed inset-0 bg-[#0B131C]/65"
          />
          <div className="relative z-10 w-full max-w-[640px] max-h-[82vh] bg-white text-[#111C28] rounded-2xl border border-[#111C28]/14 shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#111C28]/10 bg-[#FAFBFD] flex items-center justify-between gap-3">
              <div>
                <h2
                  id="compare-picker-heading"
                  className="text-[18px] font-bold text-[#111C28]"
                >
                  Add product to comparison
                </h2>
                <p className="text-[12px] text-[#475569]">
                  {activeSlugs.length} of {MAX_COMPARE_ITEMS} slots used
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close product picker"
                className="w-9 h-9 rounded-full border border-[#111C28]/15 bg-white flex items-center justify-center hover:bg-[#162332] hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 border-b border-[#111C28]/10">
              <div className="relative">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#475569]"
                  aria-hidden="true"
                />
                <input
                  ref={pickerInputRef}
                  type="text"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Search rackets, shoes, bags, shuttlecocks..."
                  className="w-full h-10 pl-10 pr-4 rounded-full border border-[#111C28]/18 bg-[#F7F8FA] text-[13px] text-[#111C28] focus:outline-none focus:border-[#162332] focus:bg-white"
                />
              </div>
            </div>

            <div className="overflow-y-auto p-4 space-y-2 flex-1">
              {compareCatalogStatus === "loading" &&
              compareCatalogList.length === 0 ? (
                <p className="text-center py-8 text-[13px] text-[#475569]">
                  Loading live catalogue...
                </p>
              ) : pickerCandidates.length === 0 ? (
                <p className="text-center py-8 text-[13px] text-[#475569]">
                  No matching products available to add.
                </p>
              ) : (
                pickerCandidates.map((cand) => {
                  const staticProd = PRODUCTS.find((p) => p.slug === cand.slug);
                  const thumb = resolveProductThumbnail(cand, staticProd);
                  const stock = getFriendlyAvailabilityLabel(cand);

                  return (
                    <button
                      key={cand.slug}
                      type="button"
                      onClick={() => handleAddSlug(cand.slug)}
                      className="w-full rounded-xl border border-[#111C28]/10 bg-white hover:border-[#162332] hover:bg-[#FAFBFD] p-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-lg bg-[#F2F4F7] flex items-center justify-center shrink-0 p-1.5">
                          {thumb ? (
                            <Image
                              src={thumb}
                              alt={cand.name}
                              width={42}
                              height={42}
                              unoptimized={/^https?:\/\//i.test(thumb)}
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : null}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[11px] font-medium text-[#475569] block truncate">
                            {cand.brand} · {cand.series}
                          </span>
                          <span className="text-[13.5px] font-semibold text-[#111C28] block truncate">
                            {cand.name}
                          </span>
                          <span className="text-[12px] text-[#475569] tabular-nums">
                            {formatINR((cand.pricePaise / 100))} ·{" "}
                            {stock.label}
                          </span>
                        </div>
                      </div>
                      <span className="h-8 px-3 rounded-full bg-[#162332] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0">
                        <Plus size={12} />
                        <span>Add</span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
