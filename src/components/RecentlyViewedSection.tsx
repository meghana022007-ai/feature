"use client";

import React, { useMemo } from "react";
import Image from "next/image";
import { PRODUCTS, formatINR, getProductBySlug } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";

interface RecentlyViewedSectionProps {
  excludeSlug?: string;
  limit?: number;
  liveAvailableSlugs?: Set<string> | null;
  heading?: string;
}

export function RecentlyViewedSection({
  excludeSlug,
  limit = 4,
  liveAvailableSlugs = null,
  heading = "Recently Viewed",
}: RecentlyViewedSectionProps) {
  const { recentlyViewedSlugs } = useMotionContext();

  const items = useMemo(() => {
    const isStaticExport = process.env.NEXT_PUBLIC_GITHUB_PAGES === "true";
    if (!isStaticExport && liveAvailableSlugs === null) {
      return [];
    }
    const unique = Array.from(
      new Set(
        recentlyViewedSlugs.filter(
          (s) =>
            s !== excludeSlug &&
            (liveAvailableSlugs === null || liveAvailableSlugs.has(s))
        )
      )
    ).slice(0, limit);
    return unique
      .map(
        (slug) =>
          getProductBySlug(slug) ??
          PRODUCTS.find((p) => p.slug === slug) ??
          null
      )
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [recentlyViewedSlugs, excludeSlug, limit, liveAvailableSlugs]);

  if (items.length === 0) return null;

  return (
    <section
      aria-label={heading}
      className="pt-8 border-t border-[#111C28]/10 space-y-4"
    >
      <h2
        className="text-[20px] sm:text-[24px] font-bold tracking-[-0.02em] text-[#111C28]"
        style={{
          fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
        }}
      >
        {heading}
      </h2>

      <div className="flex gap-3.5 overflow-x-auto pb-1 snap-x lg:grid lg:grid-cols-4 lg:gap-4 lg:overflow-visible lg:pb-0">
        {items.map((item) => (
          <TransitionLink
            key={item.slug}
            href={`/products/${item.slug}`}
            className="group w-[268px] sm:w-[292px] lg:w-full shrink-0 snap-start border border-[#111C28]/10 rounded-2xl p-3 bg-white hover:border-[#111C28]/25 hover:shadow-[0_8px_20px_rgba(17,28,40,0.06)] transition-all flex items-center gap-3.5"
          >
            {/* Left Image Container */}
            <div className="relative w-[84px] h-[84px] sm:w-[92px] sm:h-[92px] shrink-0 rounded-xl bg-[#F2F4F7] p-1.5 flex items-center justify-center overflow-hidden">
              {item.front ? (
                <Image
                  src={item.front}
                  unoptimized={/^https?:\/\//i.test(item.front)}
                  alt={`${item.brand} ${item.name} (${item.specs.weight}, ${item.specs.balance})`}
                  fill
                  sizes="96px"
                  quality={82}
                  loading="lazy"
                  className="object-contain p-1 group-hover:scale-[1.06] transition-transform duration-300"
                />
              ) : (
                <AccessoryArtwork
                  product={item}
                  className="w-full h-full max-h-[84%] max-w-[84%] text-[#111C28]/80 group-hover:scale-[1.06] transition-transform duration-300"
                />
              )}
            </div>

            {/* Right Information Column */}
            <div className="min-w-0 flex-1 flex flex-col justify-between gap-1.5">
              <div className="space-y-0.5">
                <span className="text-[11px] font-medium text-[#475569] block truncate">
                  {item.brand} · {item.series}
                </span>
                <h3 className="font-semibold text-[13.5px] sm:text-[14px] text-[#111C28] leading-[1.3] group-hover:underline underline-offset-2 line-clamp-2 min-h-[2.6em]">
                  {item.name}
                </h3>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[14.5px] font-bold text-[#111C28] tabular-nums leading-none">
                  {formatINR(item.price)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${
                    item.inStock ? "text-emerald-700" : "text-[#64748B]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      item.inStock ? "bg-emerald-600" : "bg-[#94A3B8]"
                    }`}
                    aria-hidden="true"
                  />
                  {item.inStock ? "In stock" : "Out of stock"}
                </span>
              </div>
            </div>
          </TransitionLink>
        ))}
      </div>
    </section>
  );
}
