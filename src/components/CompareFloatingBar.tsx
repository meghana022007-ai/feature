"use client";

import React from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { AlertCircle, GitCompareArrows, Plus, X } from "lucide-react";
import { PRODUCTS } from "@/data/products";
import { MAX_COMPARE_ITEMS, resolveProductThumbnail } from "@/lib/compareSpecs";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { CollectionCompareModal } from "@/components/CollectionCompareModal";

export function CompareFloatingBar() {
  const pathname = usePathname();
  const {
    compareSlugs,
    compareItems,
    unavailableCompareSlugs,
    compareOpen,
    compareLimitNotice,
    compareCatalogStatus,
    removeFromCompare,
    clearCompare,
    openCompare,
    closeCompare,
    clearCompareLimitNotice,
    ensureCompareCatalog,
  } = useMotionContext();

  const hideFloatingTray =
    !pathname ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/compare") ||
    pathname.startsWith("/cart") ||
    pathname.startsWith("/account") ||
    compareOpen;

  const isPdp = pathname?.startsWith("/products/") ?? false;
  const hasItems = compareSlugs.length > 0;
  const canOpenCompare = compareSlugs.length >= 2;
  const itemBySlug = new Map(compareItems.map((p) => [p.slug, p]));
  const canAddMore = compareSlugs.length < MAX_COMPARE_ITEMS;

  const chipMaxWidthClass =
    compareSlugs.length <= 2
      ? "max-w-[180px] sm:max-w-[215px]"
      : compareSlugs.length === 3
      ? "max-w-[155px] sm:max-w-[175px]"
      : "max-w-[135px] sm:max-w-[150px]";

  const shareQuery = encodeURIComponent(compareSlugs.join(","));
  const fullCompareHref = shareQuery ? `/compare?items=${shareQuery}` : "/compare";
  const addMoreHref = shareQuery
    ? `/compare?items=${shareQuery}&add=1`
    : "/compare?add=1";

  return (
    <>
      {!hideFloatingTray && (hasItems || compareLimitNotice) && (
        <div
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-[75] w-[calc(100%-20px)] max-w-[1220px] pointer-events-none space-y-2 ${
            isPdp ? "bottom-16 md:bottom-5" : "bottom-3 sm:bottom-5"
          }`}
        >
          {compareLimitNotice && (
            <div
              role="status"
              className="pointer-events-auto mx-auto w-fit max-w-full rounded-full bg-[#162332] text-white border border-white/15 px-4 py-2 shadow-lg flex items-center gap-2 text-[12px] font-medium"
            >
              <AlertCircle size={14} className="shrink-0 text-amber-300" />
              <span>{compareLimitNotice}</span>
              <button
                type="button"
                onClick={clearCompareLimitNotice}
                aria-label="Dismiss notice"
                className="p-0.5 text-white/75 hover:text-white cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {hasItems && (
            <aside
              aria-label="Product comparison tray"
              className="pointer-events-auto rounded-2xl bg-white text-[#111C28] border border-[#111C28]/14 shadow-[0_16px_44px_rgba(17,28,40,0.16)] px-3.5 py-2.5 sm:px-4 sm:py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-4"
            >
              {/* Left: Count + Selected Product Chips + Compact "+ Add product" */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0 flex-1">
                <div className="flex items-center justify-between sm:justify-start gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#111C28] whitespace-nowrap">
                    <GitCompareArrows
                      size={15}
                      className="text-[#162332]"
                      aria-hidden="true"
                    />
                    <span>
                      {compareSlugs.length} of {MAX_COMPARE_ITEMS} products
                    </span>
                  </span>

                  <button
                    type="button"
                    onClick={clearCompare}
                    className="sm:hidden text-[12px] font-medium text-[#475569] hover:text-[#111C28] cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>

                {/* Selected Items + Single Compact "+ Add product" Trigger */}
                <div className="flex items-center gap-2 overflow-x-auto lg:overflow-visible lg:flex-wrap no-scrollbar">
                  {compareSlugs.map((slug) => {
                    const live = itemBySlug.get(slug);
                    const staticMatch = PRODUCTS.find((p) => p.slug === slug);
                    const name =
                      live?.name ??
                      staticMatch?.name ??
                      slug.replaceAll("-", " ");
                    const thumb = live
                      ? resolveProductThumbnail(live, staticMatch)
                      : "";

                    return (
                      <div
                        key={slug}
                        className={`inline-flex items-center gap-2 h-9 pl-1.5 pr-2 rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] shrink-0 ${chipMaxWidthClass}`}
                      >
                        <div className="w-6 h-6 rounded-md bg-white border border-[#111C28]/8 flex items-center justify-center overflow-hidden shrink-0">
                          {thumb ? (
                            <Image
                              src={thumb}
                              unoptimized={/^https?:\/\//i.test(thumb)}
                              alt={name}
                              width={24}
                              height={24}
                              className="w-5 h-5 object-contain"
                            />
                          ) : (
                            <span className="text-[10px] font-semibold text-[#64748B]">
                              ?
                            </span>
                          )}
                        </div>
                        <span className="text-[12px] font-medium text-[#111C28] truncate">
                          {name}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFromCompare(slug)}
                          aria-label={`Remove ${name} from comparison`}
                          className="w-5 h-5 rounded-full hover:bg-white text-[#475569] hover:text-[#111C28] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}

                  {canAddMore && (
                    <TransitionLink
                      href={addMoreHref}
                      className="inline-flex items-center gap-1 h-9 px-3 rounded-xl border border-dashed border-[#111C28]/22 bg-[#FAFBFD] hover:border-[#162332] hover:bg-white text-[12px] font-medium text-[#475569] hover:text-[#111C28] shrink-0 whitespace-nowrap transition-colors"
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>Add product</span>
                    </TransitionLink>
                  )}
                </div>
              </div>

              {/* Right: Clear all, Full comparison & Compare products */}
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={clearCompare}
                  className="hidden sm:inline-flex h-9 px-3.5 rounded-full border border-[#111C28]/15 bg-white text-[#475569] hover:text-[#111C28] hover:border-[#111C28] text-[12px] font-medium items-center whitespace-nowrap transition-colors cursor-pointer"
                >
                  Clear all
                </button>

                <TransitionLink
                  href={fullCompareHref}
                  className="hidden sm:inline-flex h-9 px-3.5 rounded-full border border-[#111C28]/18 bg-white text-[#111C28] hover:border-[#111C28] text-[12px] font-semibold items-center whitespace-nowrap transition-colors"
                >
                  Full comparison
                </TransitionLink>

                <button
                  type="button"
                  disabled={!canOpenCompare}
                  onClick={openCompare}
                  title={
                    canOpenCompare
                      ? "Compare selected products"
                      : "Select at least 2 products to compare"
                  }
                  className={`flex-1 sm:flex-none h-9 px-4 sm:px-5 rounded-full text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                    canOpenCompare
                      ? "bg-[#162332] text-white hover:bg-[#0B131C] cursor-pointer"
                      : "bg-[#E2E8F0] text-[#475569] cursor-not-allowed"
                  }`}
                >
                  <GitCompareArrows size={14} aria-hidden="true" />
                  <span>
                    {canOpenCompare
                      ? "Compare products"
                      : "Select 2+ to compare"}
                  </span>
                </button>
              </div>
            </aside>
          )}
        </div>
      )}

      <CollectionCompareModal
        open={compareOpen}
        items={compareItems}
        compareSlugs={compareSlugs}
        unavailableSlugs={unavailableCompareSlugs}
        catalogProducts={
          process.env.NEXT_PUBLIC_GITHUB_PAGES === "true" ? PRODUCTS : []
        }
        catalogStatus={compareCatalogStatus}
        onRetryCatalog={() => {
          void ensureCompareCatalog(true);
        }}
        onClose={closeCompare}
        onRemove={removeFromCompare}
        onClear={clearCompare}
      />
    </>
  );
}
