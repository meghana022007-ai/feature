"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import { ArrowRight, Check, Layers, ShoppingBag, Sliders, Wallet } from "lucide-react";
import { assetUrl } from "@/config/site";
import { KitMode } from "@/lib/courtKitBuilder";
import { TransitionLink } from "@/components/TransitionLink";

interface KitModeOption {
  id: KitMode;
  label: string;
  summary: string;
}

const KIT_MODE_OPTIONS: KitModeOption[] = [
  {
    id: "beginner",
    label: "Beginner Kit",
    summary: "Easy-handling essentials to help you build confidence on court.",
  },
  {
    id: "tournament",
    label: "Tournament Kit",
    summary: "Match-ready equipment chosen for faster rallies and long play.",
  },
  {
    id: "custom",
    label: "Custom Kit",
    summary: "Start empty and pick every item to match your exact preferences.",
  },
];

const KIT_HIGHLIGHTS = [
  {
    icon: Sliders,
    title: "Built Around Your Game",
    text: "Swap any racket, shoe size, bag, or grip in seconds.",
  },
  {
    icon: Wallet,
    title: "Flexible Budget",
    text: "Mix everyday essentials and pro models to suit your spend.",
  },
  {
    icon: ShoppingBag,
    title: "One Combined Bag",
    text: "Review your full setup together and add to bag in one step.",
  },
];

export function CourtKitEntry() {
  const [selectedMode, setSelectedMode] = useState<KitMode>("tournament");

  const activeOption =
    KIT_MODE_OPTIONS.find((opt) => opt.id === selectedMode) ?? KIT_MODE_OPTIONS[1];

  const bundlePieces = useMemo(
    () => [
      {
        id: "racket",
        label: "Racket",
        src:
          selectedMode === "beginner"
            ? "/products/nanoflare-700-pro-cyan/front.png"
            : selectedMode === "custom"
            ? "/products/arcsaber-11-pro-emerald/front.png"
            : "/images/runway-racket-navy.png",
        alt: "Badminton racket in your custom kit",
      },
      {
        id: "shoes",
        label: "Court Shoes",
        src:
          selectedMode === "beginner"
            ? "/products/power-cushion-cascade-navy/front.png"
            : "/products/power-cushion-65z3-sand/front.png",
        alt: "Non-marking badminton court shoes in your kit",
      },
      {
        id: "bag",
        label: "Kit Bag",
        src:
          selectedMode === "beginner"
            ? "/products/team-duffel-92421-crimson/front.png"
            : "/products/pro-racquet-bag-92429-obsidian/front.png",
        alt: "Badminton kit bag in your bundle",
      },
      {
        id: "shuttles",
        label: "Shuttles",
        src: "/images/find-your-gear-shuttlecock.png",
        alt: "Badminton shuttlecocks for court play",
      },
      {
        id: "grip",
        label: "Grip",
        src:
          selectedMode === "custom"
            ? "/products/super-grap-ac102ex-black/front.png"
            : "/products/super-grap-ac102ex-red/front.png",
        alt: "Badminton overgrip wrap",
      },
    ],
    [selectedMode]
  );

  return (
    <section
      id="court-kit-builder-entry"
      data-theme="light"
      className="relative w-full bg-[var(--brand-surface-muted)] text-[var(--brand-ink)] border-t border-[var(--brand-border-light)] section-band"
    >
      <div className="site-container">
        <div className="rounded-[24px] sm:rounded-[30px] border border-[var(--brand-border-light)] bg-white p-4 min-[375px]:p-6 sm:p-8 lg:p-10 shadow-[0_12px_36px_rgba(17,28,40,0.04)] grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 items-center">
          {/* Left: Heading, Selectable Kit Modes, Highlights & CTA */}
          <div className="lg:col-span-6 flex flex-col gap-5">
            <div>
              <h2 className="section-title text-[var(--brand-ink)] uppercase">
                BUILD YOUR OWN KIT.
              </h2>
              <p className="section-subtitle mt-2">
                Everything you need to get court-ready, in one place.
              </p>
            </div>

            {/* Selectable Starting Modes */}
            <div>
              <span className="text-xs font-semibold text-[var(--brand-ink-muted)] block mb-2.5">
                Choose a starting point
              </span>
              <div
                role="radiogroup"
                aria-label="Kit starting modes"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              >
                {KIT_MODE_OPTIONS.map((option) => {
                  const active = option.id === selectedMode;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setSelectedMode(option.id)}
                      className={`min-h-[44px] px-3.5 py-2.5 rounded-2xl border text-left transition-all flex items-center justify-between gap-2 ${
                        active
                          ? "border-[#162332] bg-[#162332] text-white shadow-sm"
                          : "border-black/12 bg-[#F7F8FA] text-[#111C28] hover:border-black/30 hover:bg-[#EFEFF2]"
                      }`}
                    >
                      <span className="text-xs sm:text-[13px] font-semibold leading-tight">
                        {option.label}
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          active
                            ? "border-white bg-white text-[#162332]"
                            : "border-black/25 bg-white"
                        }`}
                      >
                        {active && <Check size={10} strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[var(--brand-ink-muted)] mt-2.5 min-h-[1.25rem]">
                {activeOption.summary}
              </p>
            </div>

            {/* Customer Benefits */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 items-stretch">
              {KIT_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-[var(--brand-surface-subtle)] border border-[var(--brand-border-light)] p-3.5 flex flex-col gap-1.5 h-full"
                  >
                    <Icon size={15} className="text-[var(--brand-ink-strong)]" />
                    <span className="text-xs font-semibold text-[var(--brand-ink)]">
                      {item.title}
                    </span>
                    <span className="text-[11.5px] leading-snug text-[var(--brand-ink-muted)]">
                      {item.text}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Primary CTA */}
            <div className="pt-1">
              <TransitionLink
                href={`/court-kit-builder?mode=${selectedMode}`}
                className="btn-brand-primary"
              >
                <span>Build Your Kit</span>
                <ArrowRight size={14} strokeWidth={2} />
              </TransitionLink>
            </div>
          </div>

          {/* Right: Compact Multi-Equipment Bundle Showcase */}
          <div className="lg:col-span-6">
            <div className="rounded-[20px] sm:rounded-[24px] bg-[#EEF0F4] border border-black/8 p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3.5 px-1">
                <span className="text-xs font-semibold text-[#111C28]">
                  {activeOption.label} Bundle
                </span>
                <span className="text-[11px] font-medium text-black/60">
                  6 equipment categories
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {bundlePieces.map((piece) => (
                  <div
                    key={piece.id}
                    className="rounded-2xl bg-white border border-black/8 p-3 flex flex-col items-center justify-between h-[124px] sm:h-[138px]"
                  >
                    <div className="w-full flex-1 flex items-center justify-center overflow-hidden">
                      <Image
                        src={assetUrl(piece.src)}
                        unoptimized={/^https?:\/\//i.test(assetUrl(piece.src))}
                        alt={piece.alt}
                        width={200}
                        height={200}
                        sizes="130px"
                        quality={80}
                        loading="lazy"
                        className="max-h-[86%] max-w-[90%] w-auto h-auto object-contain product-shadow-light transition-transform duration-300"
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-[#111C28] pt-1.5">
                      {piece.label}
                    </span>
                  </div>
                ))}

                {/* Strings Tile using authentic AccessoryArtwork */}
                <div className="rounded-2xl bg-white border border-black/8 p-3 flex flex-col items-center justify-between h-[124px] sm:h-[138px]">
                  <div className="w-full flex-1 flex items-center justify-center text-[#162332] overflow-hidden">
                    <div className="w-12 h-12 rounded-2xl bg-[#F2F4F7] border border-[#111C28]/10 flex items-center justify-center">
                      <Layers size={22} strokeWidth={1.6} className="text-[#162332]" />
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-[#111C28] pt-1.5">
                    Strings
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
