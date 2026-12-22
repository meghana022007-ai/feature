"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Product } from "@/data/products";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";
import { useMotionContext } from "@/providers/MotionProvider";

interface ProductGalleryProps {
  product: Product;
  images: string[];
  activeIndex: number;
  selectedColour: string;
  isWishlisted: boolean;
  onSelectIndex: (index: number) => void;
  onToggleWishlist: () => void;
  onFullscreenChange?: (open: boolean) => void;
}

const GALLERY_HEIGHT_BY_CATEGORY: Record<string, string> = {
  racquets: "h-[340px] sm:h-[430px] md:h-[480px] lg:h-[540px]",
  shoes: "h-[270px] sm:h-[330px] md:h-[380px] lg:h-[420px]",
  bags: "h-[270px] sm:h-[330px] md:h-[380px] lg:h-[420px]",
  apparel: "h-[300px] sm:h-[360px] md:h-[420px] lg:h-[460px]",
  accessories: "h-[290px] sm:h-[350px] md:h-[400px] lg:h-[440px]",
};

export function ProductGallery({
  product,
  images,
  activeIndex,
  selectedColour,
  isWishlisted,
  onSelectIndex,
  onToggleWishlist,
  onFullscreenChange,
}: ProductGalleryProps) {
  const safeIdx = activeIndex < images.length ? activeIndex : 0;
  const activeImage = images[safeIdx] ?? "";
  const hasMultiple = images.length > 1;

  const [zoomActive, setZoomActive] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const fullscreenBtnRef = useRef<HTMLButtonElement>(null);
  const fullscreenDialogRef = useRef<HTMLDivElement>(null);
  const fullscreenCloseBtnRef = useRef<HTMLButtonElement>(null);
  const { acquireScrollLock } = useMotionContext();

  const stageHeightClass =
    GALLERY_HEIGHT_BY_CATEGORY[product.category] ??
    GALLERY_HEIGHT_BY_CATEGORY.accessories;

  const displayProductName = product.name
    .toLowerCase()
    .startsWith(product.brand.toLowerCase())
    ? product.name
    : `${product.brand} ${product.name}`;
  const altText = `${displayProductName} (${selectedColour}) — ${[
    product.specs.weight,
    product.specs.balance,
  ]
    .filter(Boolean)
    .join(" ")}`.trim();

  const updateFullscreen = (next: boolean) => {
    setFullscreenOpen(next);
    onFullscreenChange?.(next);
    if (!next) {
      window.requestAnimationFrame(() => fullscreenBtnRef.current?.focus());
    }
  };

  useEffect(() => {
    if (!fullscreenOpen) return;
    const releaseLock = acquireScrollLock();
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(() =>
      fullscreenCloseBtnRef.current?.focus()
    );

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        updateFullscreen(false);
      } else if (e.key === "ArrowRight" && hasMultiple) {
        onSelectIndex((safeIdx + 1) % images.length);
      } else if (e.key === "ArrowLeft" && hasMultiple) {
        onSelectIndex((safeIdx - 1 + images.length) % images.length);
      } else if (e.key === "Tab" && fullscreenDialogRef.current) {
        const focusables = Array.from(
          fullscreenDialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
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
      window.cancelAnimationFrame(raf);
      releaseLock();
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreenOpen, hasMultiple, images.length, safeIdx, acquireScrollLock]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!zoomActive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(
      0,
      Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const y = Math.max(
      0,
      Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)
    );
    setZoomOrigin({ x, y });
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!hasMultiple || touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX;
    if (endX === undefined) return;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) < 36) return;
    if (delta < 0) {
      onSelectIndex((safeIdx + 1) % images.length);
    } else {
      onSelectIndex((safeIdx - 1 + images.length) % images.length);
    }
    setZoomActive(false);
  };

  return (
    <div className="w-full md:sticky md:top-[92px] lg:top-[96px] flex flex-col gap-3">
      {/* Main Clean Gallery Stage (Cool-grey, zero clutter badges/SKU) */}
      <div
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setZoomActive(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`relative rounded-2xl border border-[#111C28]/[0.09] ${
          activeImage ? "bg-white" : "bg-[#F5F6F8]"
        } overflow-hidden`}
      >
        {/* Top-Right Single Wishlist Action */}
        <button
          type="button"
          aria-label={
            isWishlisted
              ? `Remove ${product.name} from wishlist`
              : `Save ${product.name} to wishlist`
          }
          aria-pressed={isWishlisted}
          onClick={onToggleWishlist}
          className={`absolute top-3.5 right-3.5 z-20 w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
            isWishlisted
              ? "bg-[#162332] text-white border-[#162332]"
              : "bg-white/95 border-[#111C28]/12 text-[#111C28]/75 hover:border-[#111C28] hover:text-[#111C28]"
          }`}
        >
          <Heart size={15} fill={isWishlisted ? "currentColor" : "none"} />
        </button>

        {/* Stage Interactive Image Frame */}
        <div
          role="button"
          tabIndex={0}
          aria-label={
            zoomActive
              ? "Reset product image zoom"
              : "Toggle product image zoom"
          }
          onClick={() => setZoomActive((z) => !z)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setZoomActive((z) => !z);
            } else if (e.key === "ArrowRight" && hasMultiple) {
              e.preventDefault();
              onSelectIndex((safeIdx + 1) % images.length);
            } else if (e.key === "ArrowLeft" && hasMultiple) {
              e.preventDefault();
              onSelectIndex((safeIdx - 1 + images.length) % images.length);
            }
          }}
          className={`relative ${stageHeightClass} w-full p-4 sm:p-5 flex items-center justify-center overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#162332] ${
            zoomActive ? "cursor-zoom-out" : "cursor-zoom-in"
          }`}
        >
          <div
            className="relative w-full h-full flex items-center justify-center transition-transform duration-200 ease-out"
            style={{
              transform: zoomActive ? "scale(1.65)" : "scale(1)",
              transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
            }}
          >
            {activeImage ? (
              <Image
                src={activeImage}
                alt={altText}
                fill
                priority
                unoptimized={/^https?:\/\//i.test(activeImage)}
                sizes="(max-width: 767px) 92vw, (max-width: 1279px) 52vw, 720px"
                quality={88}
                draggable={false}
                className="object-contain object-center select-none pointer-events-none"
              />
            ) : (
              <AccessoryArtwork
                product={product}
                priority
                alt={altText}
                className="w-full h-full max-h-[82%] max-w-[82%] text-[#111C28]/85 pointer-events-none"
              />
            )}
          </div>
        </div>

        {/* Left/Right Navigation Controls (Only when multiple real images exist) */}
        {hasMultiple && (
          <>
            <button
              type="button"
              aria-label="Previous product image"
              onClick={() => {
                onSelectIndex((safeIdx - 1 + images.length) % images.length);
                setZoomActive(false);
              }}
              className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full border border-[#111C28]/12 bg-white/95 text-[#111C28]/80 hover:border-[#111C28] hover:text-[#111C28] hidden sm:flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              aria-label="Next product image"
              onClick={() => {
                onSelectIndex((safeIdx + 1) % images.length);
                setZoomActive(false);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full border border-[#111C28]/12 bg-white/95 text-[#111C28]/80 hover:border-[#111C28] hover:text-[#111C28] hidden sm:flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
          </>
        )}

        {/* Bottom-Right Subtle Zoom & Fullscreen Controls */}
        <div className="absolute bottom-3.5 right-3.5 z-20 flex items-center gap-1.5">
          {hasMultiple && (
            <div className="flex items-center px-1.5 h-8 rounded-full bg-white/95 border border-[#111C28]/12 mr-0.5">
              {images.map((imgSrc, idx) => (
                <button
                  key={imgSrc}
                  type="button"
                  aria-label={`View image ${idx + 1} of ${images.length}`}
                  onClick={() => {
                    onSelectIndex(idx);
                    setZoomActive(false);
                  }}
                  className="min-w-[24px] h-8 px-1 flex items-center justify-center cursor-pointer"
                >
                  <span
                    className={`h-1.5 rounded-full transition-all block ${
                      idx === safeIdx
                        ? "w-4 bg-[#162332]"
                        : "w-1.5 bg-[#111C28]/25 hover:bg-[#111C28]/55"
                    }`}
                  />
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setZoomActive((z) => !z)}
            aria-label={zoomActive ? "Zoom out" : "Zoom in product image"}
            className="w-8 h-8 rounded-full border border-[#111C28]/12 bg-white/95 text-[#111C28]/80 hover:border-[#111C28] hover:text-[#111C28] flex items-center justify-center transition-colors cursor-pointer"
          >
            {zoomActive ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
          </button>

          {activeImage && (
            <button
              ref={fullscreenBtnRef}
              type="button"
              onClick={() => {
                setZoomActive(false);
                updateFullscreen(true);
              }}
              aria-label="Open full-screen product view"
              className="w-8 h-8 rounded-full border border-[#111C28]/12 bg-white/95 text-[#111C28]/80 hover:border-[#111C28] hover:text-[#111C28] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Maximize2 size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Real Multi-Image Thumbnails (Only shown if >1 unique product images exist) */}
      {hasMultiple && (
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
          {images.map((imgSrc, idx) => {
            const selected = idx === safeIdx;
            return (
              <button
                key={imgSrc}
                type="button"
                aria-label={`Select angle ${idx + 1} for ${product.name}`}
                aria-pressed={selected}
                onClick={() => {
                  onSelectIndex(idx);
                  setZoomActive(false);
                }}
                className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl border p-2 bg-white shrink-0 overflow-hidden transition-all cursor-pointer ${
                  selected
                    ? "border-[#162332] ring-1 ring-[#162332]"
                    : "border-[#111C28]/12 opacity-75 hover:opacity-100 hover:border-[#111C28]/40"
                }`}
              >
                <Image
                  src={imgSrc}
                  alt={`${product.brand} ${product.name} (${selectedColour}) angle ${idx + 1}`}
                  fill
                  unoptimized={/^https?:\/\//i.test(imgSrc)}
                  sizes="80px"
                  quality={80}
                  loading="lazy"
                  className="object-contain p-1.5"
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Full-Screen Lightbox Dialog */}
      {fullscreenOpen && activeImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${product.name} full-screen view`}
          onClick={() => updateFullscreen(false)}
          className="fixed inset-0 z-[95] bg-[#0B131C]/90 flex items-center justify-center p-4 sm:p-8"
        >
          <div
            ref={fullscreenDialogRef}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl h-[82vh] rounded-2xl bg-[#F2F4F7] border border-white/20 p-6 sm:p-10 flex items-center justify-center overflow-hidden"
          >
            <button
              ref={fullscreenCloseBtnRef}
              type="button"
              onClick={() => updateFullscreen(false)}
              aria-label="Close full-screen product view"
              className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-[#162332] text-white hover:bg-[#0B131C] flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="relative w-full h-full">
              <Image
                src={activeImage}
                alt={altText}
                fill
                unoptimized={/^https?:\/\//i.test(activeImage)}
                sizes="(max-width: 1024px) 92vw, 900px"
                quality={88}
                className="object-contain object-center"
              />
            </div>

            {hasMultiple && (
              <>
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={() =>
                    onSelectIndex((safeIdx - 1 + images.length) % images.length)
                  }
                  className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white text-[#111C28] border border-[#111C28]/15 hover:border-[#111C28] flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={() => onSelectIndex((safeIdx + 1) % images.length)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white text-[#111C28] border border-[#111C28]/15 hover:border-[#111C28] flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight size={18} />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
