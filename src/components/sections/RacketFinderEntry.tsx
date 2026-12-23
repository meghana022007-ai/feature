"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { motion } from "motion/react";
import {
  ArrowRight,
  Compass,
  GitCompareArrows,
  Layers,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { MOTION, assetUrl } from "@/config/site";
import { formatINR } from "@/data/products";
import type { FilterableProduct } from "@/lib/collectionFilter";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { SplitBlurText } from "@/components/reactbits/SplitBlurText";

interface CriterionHighlight {
  id: "level" | "style" | "budget";
  title: string;
  detail: string;
  Icon: React.ComponentType<{
    size?: number;
    strokeWidth?: number;
    className?: string;
  }>;
}

const CRITERIA: CriterionHighlight[] = [
  {
    id: "level",
    title: "Playing Level",
    detail: "Beginner, intermediate, or tour-level control.",
    Icon: Layers,
  },
  {
    id: "style",
    title: "Playing Style",
    detail: "Power smashes, fast rallies, or all-round precision.",
    Icon: Compass,
  },
  {
    id: "budget",
    title: "Budget",
    detail: "Clear options across every price range.",
    Icon: Wallet,
  },
];

interface EntryProductView {
  slug: string;
  brand: string;
  name: string;
  price: number;
  front: string;
  devImageTransform?: FilterableProduct["devImageTransform"];
  specs: {
    weight: string;
    balance: string;
    flex: string;
    level: string;
  };
}

export function RacketFinderEntry() {
  const { reducedMotion, isCompared, toggleCompare } = useMotionContext();
  const [activeCriterion, setActiveCriterion] =
    useState<CriterionHighlight["id"]>("style");
  const [liveRacquets, setLiveRacquets] = useState<EntryProductView[]>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/products?category=racquets", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.products)) return;
        const racquets = (json.products as FilterableProduct[]).filter(
          (p) => p.category === "racquets" && Boolean(p.images[0])
        );
        // Prefer transparent RGBA PNG cutouts so rackets blend seamlessly with zero white square box
        const pngOnly = racquets.filter((p) => /\.png(\?|$)/i.test(p.images[0] || ""));
        // Prefer Hundred diagonal PNGs first (same native angle & transparent alpha), then any PNG
        const hundredPngs = pngOnly.filter((p) => p.brand.toLowerCase() === "hundred");
        const ordered =
          hundredPngs.length >= 3
            ? hundredPngs
            : pngOnly.length >= 3
            ? pngOnly
            : [...pngOnly, ...racquets.filter((p) => !pngOnly.includes(p))];
        const mapped = ordered.slice(0, 3).map((p) => ({
          slug: p.slug,
          brand: p.brand,
          name: p.name,
          price: p.pricePaise / 100,
          front: p.images[0] ?? "",
          devImageTransform: p.devImageTransform,
          specs: {
            weight: p.specs.weight || "",
            balance: p.specs.balance || "",
            flex: p.specs.flex || "",
            level: p.specs.level || "",
          },
        }));
        setLiveRacquets(mapped);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const rackets = useMemo(() => {
    return CRITERIA.map((c, idx) => ({
      criterion: c,
      product: liveRacquets[idx],
    })).filter((entry): entry is { criterion: CriterionHighlight; product: EntryProductView } =>
      Boolean(entry.product)
    );
  }, [liveRacquets]);

  const activeEntry =
    rackets.find((r) => r.criterion.id === activeCriterion) ?? rackets[0];

  return (
    <section
      id="smart-racket-finder"
      data-theme="light"
      className="relative w-full bg-[var(--brand-surface-white)] text-[var(--brand-ink)] pt-[var(--homepage-pair-y)] section-band-bottom"
    >
      <div className="site-container">
        <div className="rounded-[24px] sm:rounded-[30px] overflow-hidden border border-[var(--brand-border-light)] bg-[#FAFBFD] shadow-[0_18px_50px_rgba(17,28,40,0.05)] grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Side: Clean Off-White Editorial Panel */}
          <div className="lg:col-span-6 p-5 min-[375px]:p-6 sm:p-8 lg:p-10 xl:p-12 flex flex-col justify-between gap-5 sm:gap-7">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-[var(--brand-ink-muted)]">
                <SlidersHorizontal size={14} strokeWidth={1.75} />
                <span className="section-eyebrow">SMART RACKET FINDER</span>
              </div>

              <SplitBlurText
                text="YOUR GAME. YOUR RACKET."
                as="h2"
                className="section-title text-[var(--brand-ink)] uppercase"
              />

              <p className="section-subtitle max-w-[44ch]">
                Find the perfect racket based on your playing style, experience
                and budget.
              </p>
            </div>

            {/* Interactive Three Selection Criteria */}
            <div
              className="space-y-2.5"
              role="group"
              aria-label="Key racket selection criteria"
            >
              {CRITERIA.map((item) => {
                const Icon = item.Icon;
                const isSelected = activeCriterion === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveCriterion(item.id)}
                    onFocus={() => setActiveCriterion(item.id)}
                    onClick={() => setActiveCriterion(item.id)}
                    aria-pressed={isSelected}
                    className={`group/item w-full text-left rounded-2xl px-4 py-3.5 transition-all duration-300 flex items-center justify-between gap-3.5 cursor-pointer border ${
                      isSelected
                        ? "bg-white border-[#162332]/22 shadow-[0_10px_26px_rgba(17,28,40,0.06)] translate-x-0"
                        : "bg-white/45 border-black/[0.06] hover:bg-white hover:border-[#162332]/18 hover:translate-x-0.5"
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <span
                        className={`mt-0.5 w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors duration-300 ${
                          isSelected
                            ? "bg-[#162332] text-white"
                            : "bg-[#EAECEF] text-[#1E2E3E] group-hover/item:bg-[#DCE1E7]"
                        }`}
                      >
                        <Icon size={15} strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0">
                        <p
                          className="font-semibold text-[15px] sm:text-[16px] text-[var(--brand-ink)] tracking-[-0.015em]"
                          style={{
                            fontFamily:
                              'var(--font-inter-tight), "Inter Tight", sans-serif',
                          }}
                        >
                          {item.title}
                        </p>
                        <p className="text-[13px] text-[var(--brand-ink-muted)] leading-snug mt-0.5">
                          {item.detail}
                        </p>
                      </div>
                    </div>

                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full shrink-0 transition-all duration-300 ${
                        isSelected
                          ? "bg-[#162332] scale-100"
                          : "bg-[#162332]/20 scale-75 group-hover/item:bg-[#162332]/45"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Primary CTA */}
            <div className="pt-1">
              <TransitionLink
                href="/racket-finder"
                className="btn-brand-primary w-full sm:w-auto shadow-[0_10px_28px_rgba(17,28,40,0.18)] hover:-translate-y-0.5"
              >
                <span>Find My Racket</span>
                <ArrowRight size={14} strokeWidth={2} />
              </TransitionLink>
            </div>
          </div>

          {/* Right Side: Subtle Neutral-Grey Studio Product Stage */}
          <div className="lg:col-span-6 relative min-h-[340px] sm:min-h-[450px] lg:min-h-[540px] bg-gradient-to-b from-[#F2F3F5] via-[#ECEEF1] to-[#E5E7EB] border-t lg:border-t-0 lg:border-l border-black/[0.06] flex flex-col justify-between p-5 sm:p-7 lg:p-8 overflow-hidden">
            {/* Subtle Overhead Directional Studio Key Light */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse 68% 60% at 32% 18%, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0) 64%), radial-gradient(ellipse 75% 50% at 50% 90%, rgba(17,28,40,0.06) 0%, rgba(17,28,40,0) 68%)",
              }}
            />

            {/* Enlarged Three-Racket Trio with Prominent Central Frame */}
            <div className="relative flex-1 flex items-center justify-center min-h-[250px] sm:min-h-[350px] lg:min-h-[410px] scale-[0.68] min-[375px]:scale-[0.78] sm:scale-100 origin-center">
              {/* Soft Studio Contact Shadow Beneath Central Frame */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-[6%] left-1/2 -translate-x-1/2 w-[170px] h-[24px] rounded-full blur-xl opacity-35"
                style={{
                  background:
                    "radial-gradient(ellipse at center, rgba(17,28,40,0.45) 0%, rgba(17,28,40,0) 75%)",
                }}
              />

              {rackets.map(({ criterion, product }, idx) => {
                if (!product) return null;
                const isActive = criterion.id === activeCriterion;

                const inactiveIndex = rackets
                  .filter((r) => r.criterion.id !== activeCriterion)
                  .findIndex((r) => r.criterion.id === criterion.id);

                const targetX = isActive
                  ? 0
                  : inactiveIndex === 0
                  ? -126
                  : 126;
                const targetRotate = isActive
                  ? -7
                  : inactiveIndex === 0
                  ? -16
                  : 8;
                const targetScale = isActive ? 1.06 : 0.76;
                const targetY = isActive ? 6 : 24;

                return (
                  <motion.button
                    key={product.slug}
                    type="button"
                    onClick={() => setActiveCriterion(criterion.id)}
                    aria-label={`Highlight ${product.name} for ${criterion.title}`}
                    initial={false}
                    animate={
                      reducedMotion
                        ? {
                            x: targetX,
                            y: targetY,
                            scale: targetScale,
                            rotate: targetRotate,
                            opacity: isActive ? 1 : 0.52,
                          }
                        : {
                            x: targetX,
                            y: isActive
                              ? [targetY, targetY - 7, targetY]
                              : targetY,
                            scale: targetScale,
                            rotate: targetRotate,
                            opacity: isActive ? 1 : 0.48,
                          }
                    }
                    transition={
                      reducedMotion
                        ? { duration: 0.15 }
                        : {
                            duration: 0.55,
                            ease: MOTION.easeMotion,
                            y: isActive
                              ? {
                                  repeat: Infinity,
                                  repeatType: "mirror",
                                  duration: 4.4 + idx * 0.35,
                                  ease: "easeInOut",
                                }
                              : { duration: 0.55, ease: MOTION.easeMotion },
                          }
                    }
                    style={{ zIndex: isActive ? 20 : 10 }}
                    className="absolute flex items-center justify-center cursor-pointer focus:outline-none"
                  >
                    <div className="relative h-[290px] sm:h-[355px] lg:h-[390px] w-[190px] sm:w-[235px] flex items-center justify-center">
                      <Image
                        src={assetUrl(product.front)}
                        unoptimized={/^https?:\/\//i.test(assetUrl(product.front))}
                        alt={`${product.brand} ${product.name} badminton racket`}
                        width={360}
                        height={460}
                        sizes="(max-width: 640px) 160px, 240px"
                        quality={82}
                        loading="lazy"
                        className="max-h-full max-w-full w-auto h-auto object-contain mix-blend-multiply"
                        style={{
                          transform: product.devImageTransform
                            ? `${
                                product.devImageTransform.rotateDeg
                                  ? `rotate(${product.devImageTransform.rotateDeg}deg) `
                                  : ""
                              }scale(${product.devImageTransform.scale ?? 1})`
                            : undefined,
                          filter: /\.png(\?|$)/i.test(product.front)
                            ? isActive
                              ? "drop-shadow(8px 22px 26px rgba(17, 28, 40, 0.22))"
                              : "drop-shadow(4px 12px 14px rgba(17, 28, 40, 0.10))"
                            : undefined,
                        }}
                      />
                    </div>
                  </motion.button>
                );
              })}
            </div>

            {/* Refined Floating Product Information Panel */}
            {activeEntry?.product && (
              <div className="relative z-30 mt-3 rounded-2xl bg-white/95 backdrop-blur-md border border-[var(--brand-border-light)] px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-4 shadow-[0_12px_32px_rgba(17,28,40,0.08)]">
                <div className="min-w-0 space-y-0.5">
                  <span className="text-[11px] font-medium text-[var(--brand-ink-muted)] block truncate">
                    {[
                      activeEntry.criterion.title,
                      activeEntry.product.brand,
                      activeEntry.product.specs.balance,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <p
                      className="font-bold text-[15px] sm:text-[17px] text-[var(--brand-ink)] truncate"
                      style={{
                        fontFamily:
                          'var(--font-inter-tight), "Inter Tight", sans-serif',
                      }}
                    >
                      {activeEntry.product.name}
                    </p>
                    <span className="text-[14px] sm:text-[15.5px] font-semibold text-[var(--brand-ink-strong)] tabular-nums">
                      {formatINR(activeEntry.product.price)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-pressed={isCompared(activeEntry.product.slug)}
                    aria-label={
                      isCompared(activeEntry.product.slug)
                        ? `Remove ${activeEntry.product.name} from compare`
                        : `Compare ${activeEntry.product.name}`
                    }
                    title={
                      isCompared(activeEntry.product.slug)
                        ? "Added to compare"
                        : "Compare"
                    }
                    onClick={() => toggleCompare(activeEntry.product!.slug)}
                    className={`h-10 min-h-[44px] lg:min-h-0 px-3 rounded-full border text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isCompared(activeEntry.product.slug)
                        ? "border-[#162332] bg-[#162332] text-white"
                        : "border-[#111C28]/18 bg-white text-[#111C28] hover:border-[#111C28]"
                    }`}
                  >
                    <GitCompareArrows size={13} />
                    <span className="hidden sm:inline">
                      {isCompared(activeEntry.product.slug) ? "Added" : "Compare"}
                    </span>
                  </button>

                  <TransitionLink
                    href={`/products/${activeEntry.product.slug}`}
                    className="btn-brand-primary btn-brand-sm min-h-[44px] lg:min-h-0 shrink-0"
                  >
                    <span>View Racket</span>
                    <ArrowRight size={13} strokeWidth={2} />
                  </TransitionLink>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
