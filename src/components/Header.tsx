"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Compass,
  Heart,
  Search,
  User,
  ShoppingBag,
  Menu,
  X,
  ChevronDown,
} from "lucide-react";
import {
  MEGA_MENUS,
  MORE_NAV_ITEMS,
  MOTION,
  NAV_ITEMS,
  SITE,
  type MegaMenuConfig,
  type MegaMenuKey,
} from "@/config/site";
import { formatINR, getProductBySlug, type Product } from "@/data/products";
import type { FilterableProduct } from "@/lib/collectionFilter";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";
import { HeaderSearch } from "@/components/HeaderSearch";
import { Magnet } from "@/components/reactbits/Magnet";

interface MegaFeaturedView {
  slug: string;
  brand: string;
  series: string;
  name: string;
  price: number;
  image: string;
  totalAvailable: number;
  inStock: boolean;
  devImageTransform?: FilterableProduct["devImageTransform"];
  fallbackProduct?: Product;
}

type MegaKey = MegaMenuKey | null;

function HeaderSearchUrlSync({
  pathname,
  onSyncQuery,
}: {
  pathname: string | null;
  onSyncQuery: (query: string) => void;
}) {
  const searchParams = useSearchParams();
  const urlQuery = pathname === "/search" ? searchParams.get("q") ?? "" : null;
  const prevSyncedRef = useRef<string | null>(null);

  useEffect(() => {
    if (urlQuery === null) {
      prevSyncedRef.current = null;
      return;
    }
    if (prevSyncedRef.current !== urlQuery) {
      prevSyncedRef.current = urlQuery;
      onSyncQuery(urlQuery);
    }
  }, [onSyncQuery, urlQuery]);

  return null;
}

export function Header() {
  const pathname = usePathname();
  const {
    headerTheme,
    setHeaderForceVisible,
    reducedMotion,
    cartCount,
    openCartDrawer,
    wishlistCount,
  } = useMotionContext();

  const [isCompact, setIsCompact] = useState(false);
  const [compactMenuOpen, setCompactMenuOpen] = useState(false);
  const [compactActiveTab, setCompactActiveTab] =
    useState<MegaMenuKey>("racquets");
  const [mobileStickySearchOpen, setMobileStickySearchOpen] = useState(false);
  const [activeMega, setActiveMega] = useState<MegaKey>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileExpandedKey, setMobileExpandedKey] = useState<
    MegaMenuKey | "more" | null
  >(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeSearchVariant, setActiveSearchVariant] = useState<
    "desktop" | "mobile" | null
  >(null);
  const [liveFeaturedByMega, setLiveFeaturedByMega] = useState<
    Partial<Record<MegaMenuKey, MegaFeaturedView>>
  >({});
  const headerRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const megaPanelRef = useRef<HTMLDivElement>(null);
  const compactPanelRef = useRef<HTMLDivElement>(null);
  const compactTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);
  const mobileSearchTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileSearchRowRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const closeTimeoutRef = useRef<number | null>(null);
  const hoverGuardTimerRef = useRef<number | null>(null);
  const hoverJustOpenedRef = useRef(false);
  const isCompactRef = useRef(false);

  const searchOpen = activeSearchVariant !== null;
  const isDark = headerTheme === "dark";

  const handleSyncSearchTerm = useCallback((nextQuery: string) => {
    setSearchTerm(nextQuery);
  }, []);

  useEffect(() => {
    setHeaderForceVisible(Boolean(activeMega || moreOpen || searchOpen));
  }, [activeMega, moreOpen, searchOpen, setHeaderForceVisible]);

  // Smooth hysteresis sticky state transition (2-row at top <-> compact 1-row on scroll)
  useEffect(() => {
    let rafId = 0;
    const ENTER_COMPACT_Y = 104;
    const EXIT_COMPACT_Y = 52;

    const syncCompactFromScroll = () => {
      rafId = 0;
      const y = window.scrollY || window.pageYOffset || 0;
      const prev = isCompactRef.current;
      let next = prev;
      if (!prev && y > ENTER_COMPACT_Y) {
        next = true;
      } else if (prev && y <= EXIT_COMPACT_Y) {
        next = false;
      }
      if (next !== prev) {
        isCompactRef.current = next;
        setIsCompact(next);
        if (next) {
          setActiveMega(null);
          setMoreOpen(false);
        } else {
          setCompactMenuOpen(false);
          setMobileStickySearchOpen(false);
        }
      }
    };

    const onScroll = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(syncCompactFromScroll);
    };

    rafId = window.requestAnimationFrame(syncCompactFromScroll);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const clearCloseTimer = () => {
    if (closeTimeoutRef.current !== null) {
      window.clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  const armHoverClickGuard = () => {
    if (hoverGuardTimerRef.current !== null) {
      window.clearTimeout(hoverGuardTimerRef.current);
    }
    hoverJustOpenedRef.current = true;
    hoverGuardTimerRef.current = window.setTimeout(() => {
      hoverJustOpenedRef.current = false;
      hoverGuardTimerRef.current = null;
    }, 280);
  };

  const closeAllMenus = () => {
    clearCloseTimer();
    hoverJustOpenedRef.current = false;
    setActiveMega(null);
    setMoreOpen(false);
    setCompactMenuOpen(false);
    setMobileOpen(false);
    setMobileExpandedKey(null);
    setMobileStickySearchOpen(false);
    setActiveSearchVariant(null);
  };

  const openMega = (key: MegaKey, source: "hover" | "click" = "hover") => {
    clearCloseTimer();
    if (key && source === "hover") {
      armHoverClickGuard();
    } else if (source === "click") {
      hoverJustOpenedRef.current = false;
    }
    setActiveMega(key);
    if (key) {
      setMoreOpen(false);
      setActiveSearchVariant(null);
    }
  };

  const toggleMegaByClick = (key: MegaMenuKey) => {
    clearCloseTimer();
    setMoreOpen(false);
    setActiveSearchVariant(null);
    setActiveMega((prev) => {
      // Avoid closing immediately if hover just opened this tab on mouse move + click
      if (prev === key && hoverJustOpenedRef.current) {
        hoverJustOpenedRef.current = false;
        return prev;
      }
      hoverJustOpenedRef.current = false;
      return prev === key ? null : key;
    });
  };

  const openMore = (source: "hover" | "click" = "hover") => {
    clearCloseTimer();
    if (source === "hover") {
      armHoverClickGuard();
    } else {
      hoverJustOpenedRef.current = false;
    }
    setActiveMega(null);
    setMoreOpen(true);
    setActiveSearchVariant(null);
  };

  const scheduleCloseMega = () => {
    clearCloseTimer();
    closeTimeoutRef.current = window.setTimeout(() => {
      setActiveMega(null);
      setMoreOpen(false);
    }, 180);
  };

  const handleSearchOpenChange = (
    variant: "desktop" | "mobile",
    open: boolean
  ) => {
    if (open) {
      clearCloseTimer();
      setActiveMega(null);
      setMoreOpen(false);
      setCompactMenuOpen(false);
      setMobileOpen(false);
      setActiveSearchVariant(variant);
    } else {
      setActiveSearchVariant((prev) => (prev === variant ? null : prev));
    }
  };

  const handleSearchNavigate = () => {
    closeAllMenus();
  };

  const focusTriggerAtOffset = (currentEl: HTMLElement, delta: number) => {
    if (!navRef.current) return;
    const triggers = Array.from(
      navRef.current.querySelectorAll<HTMLElement>("[data-nav-trigger]")
    );
    const idx = triggers.indexOf(currentEl);
    if (idx === -1 || triggers.length === 0) return;
    const nextIdx = (idx + delta + triggers.length) % triggers.length;
    triggers[nextIdx]?.focus();
  };

  const focusFirstInsidePanel = (
    panelRef: React.RefObject<HTMLElement | null>
  ) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const first =
          panelRef.current?.querySelector<HTMLElement>("a[href], button");
        first?.focus();
      });
    });
  };

  // Click outside header closes dropdowns, compact menu, and mobile drawer cleanly
  useEffect(() => {
    if (!activeMega && !moreOpen && !mobileOpen && !compactMenuOpen && !mobileStickySearchOpen) {
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        clearCloseTimer();
        setActiveMega(null);
        setMoreOpen(false);
        setCompactMenuOpen(false);
        setMobileOpen(false);
        setMobileExpandedKey(null);
        setMobileStickySearchOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [
    activeMega,
    compactMenuOpen,
    mobileOpen,
    mobileStickySearchOpen,
    moreOpen,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const hadMega = Boolean(activeMega || moreOpen);
        const hadMobileDrawer = mobileOpen;
        const hadCompact = compactMenuOpen;
        const hadMobileSearch = mobileStickySearchOpen;
        const activeEl = document.activeElement as HTMLElement | null;
        const wasInsideMobileDrawer = Boolean(
          activeEl && mobileNavRef.current?.contains(activeEl)
        );
        const wasInsideCompact = Boolean(
          activeEl && compactPanelRef.current?.contains(activeEl)
        );
        const wasInsideMega = Boolean(
          activeEl &&
            (megaPanelRef.current?.contains(activeEl) ||
              moreMenuRef.current?.contains(activeEl))
        );
        const wasInsideMobileSearch = Boolean(
          activeEl && mobileSearchRowRef.current?.contains(activeEl)
        );

        clearCloseTimer();
        setActiveMega(null);
        setMoreOpen(false);
        setCompactMenuOpen(false);
        setMobileOpen(false);
        setMobileExpandedKey(null);
        setMobileStickySearchOpen(false);
        setActiveSearchVariant(null);

        if (hadCompact && wasInsideCompact) {
          compactTriggerRef.current?.focus();
        } else if (hadMobileDrawer && wasInsideMobileDrawer) {
          mobileMenuTriggerRef.current?.focus();
        } else if (hadMega && wasInsideMega) {
          navRef.current
            ?.querySelector<HTMLElement>('[aria-expanded="true"]')
            ?.focus();
        } else if (hadMobileSearch && wasInsideMobileSearch) {
          mobileSearchTriggerRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeMega,
    compactMenuOpen,
    mobileOpen,
    mobileStickySearchOpen,
    moreOpen,
  ]);

  const isStaticExport = process.env.NEXT_PUBLIC_GITHUB_PAGES === "true";

  // Populate mega-menu featured product cards with real live inventory photos
  useEffect(() => {
    if (isStaticExport) return;
    let active = true;
    fetch("/api/products", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.products)) return;
        const products = json.products as FilterableProduct[];
        const pickBest = (cat: MegaMenuKey): MegaFeaturedView | undefined => {
          const pool = products.filter(
            (p) => p.category === cat && p.images && Boolean(p.images[0])
          );
          if (pool.length === 0) return undefined;
          const inStock = pool.filter((p) => p.inStock && p.totalAvailable > 0);
          const src = inStock.length > 0 ? inStock : pool;
          // Prefer transparent PNG cutouts (Hundred first for consistent diagonal/side angle)
          const pngs = src.filter((p) => /\.png(\?|$)/i.test(p.images[0] || ""));
          const hundredPngs = pngs.filter((p) => p.brand.toLowerCase() === "hundred");
          const ordered =
            hundredPngs.length > 0 ? hundredPngs : pngs.length > 0 ? pngs : src;
          // Prefer horizontal bag over upright Cosmogear on the bags tab
          const best =
            cat === "bags"
              ? ordered.find((p) => /meridian/i.test(p.name)) ?? ordered[0]
              : [...ordered].sort((a, b) => b.pricePaise - a.pricePaise)[0];
          if (!best) return undefined;
          return {
            slug: best.slug,
            brand: best.brand,
            series: best.series || "",
            name: best.name,
            price: best.pricePaise / 100,
            image: best.images[0],
            totalAvailable: best.totalAvailable,
            inStock: best.inStock,
            devImageTransform: best.devImageTransform,
          };
        };
        const nextMap: Partial<Record<MegaMenuKey, MegaFeaturedView>> = {
          racquets: pickBest("racquets"),
          shoes: pickBest("shoes"),
          bags: pickBest("bags"),
          accessories: pickBest("accessories"),
        };
        setLiveFeaturedByMega(nextMap);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isStaticExport]);

  const activeConfig = !isCompact && activeMega ? MEGA_MENUS[activeMega] : null;
  const featuredProduct: MegaFeaturedView | undefined = activeConfig
    ? isStaticExport
      ? (() => {
          const p = getProductBySlug(activeConfig.featuredProductSlug);
          return p
            ? {
                slug: p.slug,
                brand: p.brand,
                series: p.series,
                name: p.name,
                price: p.price,
                image: p.front,
                totalAvailable: 1,
                inStock: p.inStock,
                fallbackProduct: p,
              }
            : undefined;
        })()
      : activeMega
      ? liveFeaturedByMega[activeMega]
      : undefined
    : undefined;
  const compactConfig =
    isCompact && compactMenuOpen ? MEGA_MENUS[compactActiveTab] : null;
  const compactFeaturedProduct: MegaFeaturedView | undefined = compactConfig
    ? isStaticExport
      ? (() => {
          const p = getProductBySlug(compactConfig.featuredProductSlug);
          return p
            ? {
                slug: p.slug,
                brand: p.brand,
                series: p.series,
                name: p.name,
                price: p.price,
                image: p.front,
                totalAvailable: 1,
                inStock: p.inStock,
                fallbackProduct: p,
              }
            : undefined;
        })()
      : liveFeaturedByMega[compactActiveTab]
    : undefined;

  const showMobileSearchRow =
    !isCompact || mobileStickySearchOpen || activeSearchVariant === "mobile";

  const stickyMotionClass = reducedMotion
    ? "transition-none"
    : "transition-all duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)]";

  const renderMegaMenuBody = (
    config: MegaMenuConfig,
    featured: MegaFeaturedView | undefined
  ) => (
    <div className="px-5 sm:px-7 lg:px-9 py-5 lg:py-6 grid grid-cols-12 gap-5 lg:gap-7 items-stretch">
      <div className="col-span-12 lg:col-span-9 flex flex-col justify-between gap-4">
        <div
          className={`flex flex-wrap items-center justify-between gap-3 pb-3 border-b ${
            isDark ? "border-white/12" : "border-black/8"
          }`}
        >
          <span
            className="text-[15px] font-semibold tracking-[-0.015em]"
            style={{
              fontFamily: "var(--font-inter-tight), Inter Tight, sans-serif",
            }}
          >
            {config.label}
          </span>

          <div className="flex items-center gap-2.5">
            {config.shortcut && (
              <TransitionLink
                href={config.shortcut.href}
                onClick={() => closeAllMenus()}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.04em] transition-colors ${
                  isDark
                    ? "bg-white text-black hover:bg-white/85"
                    : "bg-[#111C28] text-white hover:bg-[#1E2E40]"
                }`}
              >
                <Compass size={13} strokeWidth={1.9} />
                <span>{config.shortcut.label}</span>
              </TransitionLink>
            )}
            <TransitionLink
              href={config.href}
              onClick={() => closeAllMenus()}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.04em] border transition-colors ${
                isDark
                  ? "border-white/25 text-white hover:bg-white/[0.1]"
                  : "border-black/15 text-[#111C28] hover:bg-black/[0.045]"
              }`}
            >
              <span>{config.viewAllLabel}</span>
              <ArrowRight size={13} strokeWidth={1.9} />
            </TransitionLink>
          </div>
        </div>

        <div
          className={`grid gap-5 lg:gap-6 ${
            config.groups.length === 3
              ? "grid-cols-2 lg:grid-cols-3"
              : "grid-cols-2 lg:grid-cols-4"
          }`}
        >
          {config.groups.map((group) => (
            <div key={group.heading} className="flex flex-col gap-2">
              <span
                className={`text-[10.5px] font-semibold uppercase tracking-[0.12em] ${
                  isDark ? "text-white/50" : "text-[#111C28]/50"
                }`}
              >
                {group.heading}
              </span>
              <ul className="flex flex-col gap-1 list-none m-0 p-0">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <TransitionLink
                      href={link.href}
                      onClick={() => closeAllMenus()}
                      className={`group/navlink inline-flex items-center justify-between w-full rounded-lg px-2 py-1 -mx-2 text-[13px] lg:text-[13.5px] font-medium transition-colors ${
                        isDark
                          ? "text-white/88 hover:text-white hover:bg-white/[0.08]"
                          : "text-[#111C28]/88 hover:text-[#111C28] hover:bg-black/[0.04]"
                      }`}
                    >
                      <span className="truncate">{link.label}</span>
                    </TransitionLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {featured && (
        <div className="hidden lg:block lg:col-span-3">
          <TransitionLink
            href={`/products/${featured.slug}`}
            onClick={() => closeAllMenus()}
            data-cursor="view"
            className={`group flex flex-col justify-between h-full p-4 rounded-2xl border transition-colors duration-200 ${
              isDark
                ? "border-white/15 bg-white/[0.04] text-white hover:border-white/35 hover:bg-white/[0.08]"
                : "border-black/10 bg-[#F6F8FB] text-[#111C28] hover:border-black/25 hover:bg-[#EFF3F8]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[10.5px] font-semibold uppercase tracking-[0.08em] truncate ${
                  isDark
                    ? "text-[var(--brand-dark-text-subtle)]"
                    : "text-[var(--brand-ink-muted)]"
                }`}
              >
                {featured.inStock && featured.totalAvailable > 0
                  ? featured.totalAvailable === 1
                    ? "Only 1 left"
                    : `${featured.totalAvailable} in stock`
                  : featured.series || featured.brand}
              </span>
              <span className="text-[12px] font-semibold tabular-nums shrink-0">
                {formatINR(featured.price)}
              </span>
            </div>

            <div className="relative w-full h-[132px] my-2.5 flex items-center justify-center overflow-hidden rounded-xl">
              {featured.image ? (
                <Image
                  src={featured.image}
                  unoptimized={/^https?:\/\//i.test(featured.image)}
                  alt={`${featured.brand} ${featured.name}`}
                  fill
                  sizes="240px"
                  className={`object-contain object-center transition-transform duration-300 group-hover:scale-105 ${
                    !isDark ? "mix-blend-multiply" : ""
                  }`}
                  style={
                    featured.devImageTransform
                      ? {
                          transform: `${
                            featured.devImageTransform.rotateDeg
                              ? `rotate(${featured.devImageTransform.rotateDeg}deg) `
                              : ""
                          }scale(${featured.devImageTransform.scale ?? 1})`,
                          ...(featured.devImageTransform.whiteLift
                            ? { filter: "brightness(1.06) contrast(1.05)" }
                            : {}),
                        }
                      : undefined
                  }
                />
              ) : featured.fallbackProduct ? (
                <AccessoryArtwork
                  product={featured.fallbackProduct}
                  className="max-h-full max-w-full w-auto h-auto transition-transform duration-300 group-hover:scale-105"
                />
              ) : null}
            </div>

            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <p
                  className={`text-[10.5px] font-semibold uppercase tracking-[0.08em] ${
                    isDark
                      ? "text-[var(--brand-dark-text-subtle)]"
                      : "text-[var(--brand-ink-muted)]"
                  }`}
                >
                  {[featured.brand, featured.series].filter(Boolean).join(" · ")}
                </p>
                <p
                  className="font-semibold text-[14.5px] leading-snug tracking-[-0.015em] truncate"
                  style={{
                    fontFamily: "var(--font-inter-tight), Inter Tight, sans-serif",
                  }}
                >
                  {featured.name}
                </p>
              </div>
              <ArrowRight
                size={14}
                strokeWidth={1.85}
                className="shrink-0 opacity-60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:opacity-100"
              />
            </div>
          </TransitionLink>
        </div>
      )}
    </div>
  );

  return (
    <header
      ref={headerRef}
      data-sticky-compact={isCompact ? "true" : "false"}
      onMouseLeave={scheduleCloseMega}
      className={`fixed left-0 right-0 z-[70] px-2 min-[375px]:px-2.5 sm:px-4 lg:px-5 pointer-events-none ${stickyMotionClass} ${
        isCompact ? "top-2 sm:top-2.5" : "top-2.5 sm:top-3.5"
      }`}
    >
      <Suspense fallback={null}>
        <HeaderSearchUrlSync
          pathname={pathname}
          onSyncQuery={handleSyncSearchTerm}
        />
      </Suspense>
      {/* Floating Rounded Translucent Capsule Navbar (Two-row at top -> Compact Single-row Sticky on scroll) */}
      <div
        className={`pointer-events-auto mx-auto w-[97%] min-[375px]:w-[95%] sm:w-[94%] backdrop-blur-xl ${stickyMotionClass} ${
          isCompact
            ? "rounded-[20px] sm:rounded-[22px]"
            : "rounded-[22px] sm:rounded-[26px]"
        } ${
          isDark
            ? "header-dark bg-[#0A0C10]/90 text-white border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.48)]"
            : isCompact
            ? "bg-white/94 text-[#111C28] border border-black/10 shadow-[0_12px_34px_rgba(15,23,42,0.12)] ring-1 ring-black/6"
            : "bg-white/90 text-[#111C28] border border-white/85 shadow-[0_10px_34px_rgba(15,23,42,0.10)] ring-1 ring-black/6"
        }`}
      >
        {/* Top Row: Left Logo (+ Compact Menu Trigger when scrolled) · Center Search · Right Controls */}
        <div
          className={`px-2 min-[375px]:px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-1 sm:gap-4 lg:gap-6 ${stickyMotionClass} ${
            isCompact ? "h-[52px] md:h-[54px]" : "h-[56px] sm:h-[62px]"
          }`}
        >
          {/* Left: Mobile Menu Trigger + Desktop Compact Menu Trigger + FEATHERS Logo */}
          <div className="flex items-center gap-0.5 min-[375px]:gap-1.5 sm:gap-2.5 shrink-0 min-w-0">
            <button
              ref={mobileMenuTriggerRef}
              type="button"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation-drawer"
              onClick={() => {
                setActiveSearchVariant(null);
                setMobileStickySearchOpen(false);
                setMobileOpen((prev) => !prev);
              }}
              className="w-10 min-[375px]:w-11 h-11 md:hidden -ml-1 rounded-full flex items-center justify-center hover:bg-current/5 transition-colors shrink-0"
            >
              {mobileOpen ? (
                <X size={19} strokeWidth={1.7} />
              ) : (
                <Menu size={19} strokeWidth={1.7} />
              )}
            </button>

            {isCompact && (
              <button
                ref={compactTriggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={compactMenuOpen}
                aria-controls="compact-category-menu"
                aria-label={
                  compactMenuOpen ? "Close category menu" : "Open categories"
                }
                onClick={() => {
                  setActiveSearchVariant(null);
                  setCompactMenuOpen((prev) => !prev);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" && !compactMenuOpen) {
                    e.preventDefault();
                    setActiveSearchVariant(null);
                    setCompactMenuOpen(true);
                    focusFirstInsidePanel(compactPanelRef);
                  }
                }}
                className={`hidden md:inline-flex items-center gap-1.5 h-10 lg:h-9 px-3 rounded-full border text-[11px] font-semibold uppercase tracking-[0.04em] transition-colors cursor-pointer ${
                  compactMenuOpen
                    ? isDark
                      ? "bg-white text-black border-white"
                      : "bg-[#111C28] text-white border-[#111C28]"
                    : isDark
                    ? "border-white/18 bg-white/[0.06] text-white/90 hover:bg-white/[0.12]"
                    : "border-black/12 bg-black/[0.04] text-[#111C28] hover:bg-black/[0.08]"
                }`}
              >
                {compactMenuOpen ? (
                  <X size={14} strokeWidth={1.9} />
                ) : (
                  <Menu size={14} strokeWidth={1.9} />
                )}
                <span className="hidden lg:inline">Menu</span>
              </button>
            )}

            <TransitionLink
              href="/"
              onClick={() => closeAllMenus()}
              className={`font-bold uppercase tracking-[-0.04em] leading-none whitespace-nowrap select-none hover:opacity-75 ${stickyMotionClass} ${
                isCompact
                  ? "text-[15px] min-[375px]:text-[17px] min-[400px]:text-[19px] sm:text-[22px] lg:text-[23px]"
                  : "text-[17px] min-[375px]:text-[19px] min-[400px]:text-[21px] sm:text-[27px]"
              }`}
              style={{
                fontFamily: "var(--font-inter-tight), Inter Tight, sans-serif",
              }}
            >
              {SITE.name}
            </TransitionLink>
          </div>

          {/* Center (Tablet & Desktop): Clean Premium Search Input */}
          <div className="hidden md:flex flex-1 max-w-[540px] lg:max-w-[600px] xl:max-w-[660px] items-center">
            <HeaderSearch
              variant="desktop"
              value={searchTerm}
              onChange={setSearchTerm}
              isDark={isDark}
              isOpen={activeSearchVariant === "desktop"}
              onOpenChange={(open) => handleSearchOpenChange("desktop", open)}
              onNavigate={handleSearchNavigate}
            />
          </div>

          {/* Right: Mobile Compact Search Toggle + Wishlist, Account & Shopping Bag Controls */}
          <div className="flex items-center justify-end gap-0.5 min-[375px]:gap-1 sm:gap-2.5 shrink-0">
            {isCompact && (
              <button
                ref={mobileSearchTriggerRef}
                type="button"
                aria-label={
                  mobileStickySearchOpen ? "Close search" : "Open search"
                }
                aria-expanded={mobileStickySearchOpen}
                onClick={() => {
                  setMobileOpen(false);
                  const next = !mobileStickySearchOpen;
                  setMobileStickySearchOpen(next);
                  if (next) {
                    window.requestAnimationFrame(() => {
                      mobileSearchRowRef.current
                        ?.querySelector<HTMLInputElement>(
                          'input[type="search"]'
                        )
                        ?.focus();
                    });
                  } else if (activeSearchVariant === "mobile") {
                    setActiveSearchVariant(null);
                  }
                }}
                className={`w-9 min-[375px]:w-10 min-[390px]:w-11 h-11 md:hidden inline-flex items-center justify-center rounded-full border transition-colors ${
                  mobileStickySearchOpen || activeSearchVariant === "mobile"
                    ? isDark
                      ? "bg-white text-black border-white"
                      : "bg-[#111C28] text-white border-[#111C28]"
                    : isDark
                    ? "border-transparent text-white/85 hover:bg-white/[0.08]"
                    : "border-transparent text-[#111C28]/80 hover:bg-black/[0.04]"
                }`}
              >
                <Search size={16} strokeWidth={1.75} />
              </button>
            )}

            <TransitionLink
              href="/wishlist"
              className={`h-11 lg:h-10 min-w-[38px] min-[390px]:min-w-[44px] px-1 min-[390px]:px-2 sm:px-3.5 inline-flex items-center justify-center gap-0.5 min-[390px]:gap-1 sm:gap-1.5 rounded-full border transition-colors ${
                pathname.startsWith("/wishlist")
                  ? isDark
                    ? "bg-white text-black border-white"
                    : "bg-black text-white border-black"
                  : isDark
                  ? "border-transparent text-white/85 hover:bg-white/[0.08] hover:border-white/20 hover:text-white"
                  : "border-transparent text-[#111C28]/80 hover:bg-black/[0.04] hover:border-black/15 hover:text-black"
              }`}
            >
              <span className="sr-only">Wishlist </span>
              <Heart
                size={16}
                strokeWidth={1.65}
                aria-hidden="true"
                className="sm:w-[18px] sm:h-[18px]"
                fill={wishlistCount > 0 ? "currentColor" : "none"}
              />
              <span className="tabular-nums text-[11px] sm:text-[12px] font-semibold leading-none">
                {wishlistCount}
              </span>
            </TransitionLink>

            <TransitionLink
              href="/account"
              aria-label="Account"
              className={`w-9 min-[375px]:w-10 min-[390px]:w-11 h-11 lg:w-10 lg:h-10 inline-flex items-center justify-center rounded-full border transition-colors ${
                pathname.startsWith("/account")
                  ? isDark
                    ? "bg-white text-black border-white"
                    : "bg-black text-white border-black"
                  : isDark
                  ? "border-transparent text-white/85 hover:bg-white/[0.08] hover:border-white/20 hover:text-white"
                  : "border-transparent text-[#111C28]/80 hover:bg-black/[0.04] hover:border-black/15 hover:text-black"
              }`}
            >
              <User size={16} strokeWidth={1.65} className="sm:w-[18px] sm:h-[18px]" />
            </TransitionLink>

            <Magnet strength={0.2}>
              <TransitionLink
                href="/cart"
                aria-label={`Bag (${cartCount})`}
                onClick={(e) => {
                  if (pathname !== "/cart") {
                    e.preventDefault();
                    openCartDrawer();
                  }
                }}
                className={`h-11 lg:h-10 inline-flex items-center gap-1 min-[390px]:gap-1.5 sm:gap-2 px-2 min-[390px]:px-3 sm:px-5 whitespace-nowrap shrink-0 text-[11px] sm:text-[12.5px] font-semibold uppercase tracking-[0.02em] sm:tracking-[0.04em] leading-none rounded-full border transition-colors ${
                  isDark
                    ? "bg-white text-black border-white hover:bg-black hover:text-white"
                    : "bg-black text-white border-black hover:bg-white hover:text-black"
                }`}
              >
                <ShoppingBag size={14} strokeWidth={1.7} aria-hidden="true" className="min-[390px]:w-[15px] min-[390px]:h-[15px] sm:w-[17px] sm:h-[17px]" />
                <span>
                  <span
                    className={
                      isCompact
                        ? "hidden min-[400px]:inline"
                        : "hidden min-[375px]:inline"
                    }
                  >
                    Bag{" "}
                  </span>
                  ({cartCount})
                </span>
              </TransitionLink>
            </Magnet>
          </div>
        </div>

        {/* Mobile Compact Search Bar Row (Visible at top, collapses smoothly on scroll) */}
        <div
          ref={mobileSearchRowRef}
          inert={showMobileSearchRow ? undefined : true}
          className={`md:hidden ${stickyMotionClass} ${
            showMobileSearchRow
              ? `max-h-[76px] opacity-100 px-4 pb-3 pt-1.5 border-t overflow-visible ${
                  isDark ? "border-white/10" : "border-black/8"
                }`
              : "max-h-0 opacity-0 px-4 py-0 border-t-0 overflow-hidden pointer-events-none"
          }`}
        >
          <HeaderSearch
            variant="mobile"
            value={searchTerm}
            onChange={setSearchTerm}
            isDark={isDark}
            isOpen={activeSearchVariant === "mobile"}
            onOpenChange={(open) => handleSearchOpenChange("mobile", open)}
            onNavigate={handleSearchNavigate}
          />
        </div>

        {/* Secondary Navigation Row: Centered Category Group + More Dropdown (Collapses smoothly on scroll) */}
        <nav
          ref={navRef}
          aria-label="Primary"
          aria-hidden={isCompact}
          inert={isCompact ? true : undefined}
          className={`hidden md:flex items-center justify-center gap-1 lg:gap-4 xl:gap-8 px-3 sm:px-5 lg:px-8 ${stickyMotionClass} ${
            isCompact
              ? "max-h-0 opacity-0 border-t-0 pointer-events-none overflow-hidden"
              : `max-h-[46px] h-[42px] opacity-100 border-t overflow-visible ${
                  isDark ? "border-white/10" : "border-black/8"
                }`
          }`}
        >
          {NAV_ITEMS.map((item) => {
            const megaKey = item.megaKey;
            const isMega = megaKey !== null;
            const isOpen = isMega && activeMega === megaKey;
            const hasQuery = item.href.includes("?");
            const isSearchRoute = (item.href as string) === "/search";
            const isActive =
              hasQuery || isSearchRoute
                ? false
                : pathname === item.href ||
                  Boolean(pathname?.startsWith(`${item.href}/`));
            const triggerClasses = `inline-flex items-center gap-0.5 xl:gap-1 px-1.5 lg:px-2 xl:px-2.5 py-1.5 rounded-full text-[10.5px] lg:text-[12px] xl:text-[13px] font-medium uppercase tracking-[0.02em] xl:tracking-[0.03em] leading-none whitespace-nowrap transition-colors duration-200 cursor-pointer ${
              isOpen || isActive
                ? isDark
                  ? "text-white bg-white/[0.12]"
                  : "text-[#111C28] bg-black/[0.06]"
                : isDark
                ? "text-white/85 hover:text-white hover:bg-white/[0.08]"
                : "text-[#111C28]/88 hover:text-[#111C28] hover:bg-black/[0.045]"
            }`;

            return (
              <div
                key={item.label}
                onMouseEnter={() => {
                  setMoreOpen(false);
                  if (megaKey) {
                    openMega(megaKey, "hover");
                  } else {
                    openMega(null);
                  }
                }}
              >
                {megaKey ? (
                  <button
                    type="button"
                    data-nav-trigger=""
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    onClick={() => toggleMegaByClick(megaKey)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight") {
                        e.preventDefault();
                        focusTriggerAtOffset(e.currentTarget, 1);
                      } else if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        focusTriggerAtOffset(e.currentTarget, -1);
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault();
                        openMega(megaKey, "click");
                        focusFirstInsidePanel(megaPanelRef);
                      }
                    }}
                    className={triggerClasses}
                  >
                    <span>{item.label}</span>
                    <ChevronDown
                      size={13}
                      strokeWidth={2}
                      aria-hidden="true"
                      className={`opacity-70 transition-transform duration-200 ${
                        isOpen ? "rotate-180 opacity-100" : ""
                      }`}
                    />
                  </button>
                ) : (
                  <TransitionLink
                    href={item.href}
                    data-nav-trigger=""
                    onClick={() => closeAllMenus()}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight") {
                        e.preventDefault();
                        focusTriggerAtOffset(e.currentTarget, 1);
                      } else if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        focusTriggerAtOffset(e.currentTarget, -1);
                      }
                    }}
                    className={triggerClasses}
                  >
                    <span>{item.label}</span>
                  </TransitionLink>
                )}
              </div>
            );
          })}

          {/* Secondary More Dropdown: Guides & Tournaments */}
          <div
            className="relative"
            onMouseEnter={() => openMore("hover")}
            onMouseLeave={scheduleCloseMega}
          >
            <button
              type="button"
              data-nav-trigger=""
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              onClick={() => {
                clearCloseTimer();
                setActiveMega(null);
                setActiveSearchVariant(null);
                setMoreOpen((prev) => {
                  if (prev && hoverJustOpenedRef.current) {
                    hoverJustOpenedRef.current = false;
                    return true;
                  }
                  hoverJustOpenedRef.current = false;
                  return !prev;
                });
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") {
                  e.preventDefault();
                  focusTriggerAtOffset(e.currentTarget, 1);
                } else if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  focusTriggerAtOffset(e.currentTarget, -1);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  openMore("click");
                  focusFirstInsidePanel(moreMenuRef);
                }
              }}
              className={`inline-flex items-center gap-0.5 xl:gap-1 px-1.5 lg:px-2 xl:px-2.5 py-1.5 rounded-full text-[10.5px] lg:text-[12px] xl:text-[13px] font-medium uppercase tracking-[0.02em] xl:tracking-[0.03em] leading-none whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                moreOpen ||
                MORE_NAV_ITEMS.some(
                  (m) => pathname === m.href || pathname?.startsWith(`${m.href}/`)
                )
                  ? isDark
                    ? "text-white bg-white/[0.12]"
                    : "text-[#111C28] bg-black/[0.06]"
                  : isDark
                  ? "text-white/85 hover:text-white hover:bg-white/[0.08]"
                  : "text-[#111C28]/88 hover:text-[#111C28] hover:bg-black/[0.045]"
              }`}
            >
              <span>More</span>
              <ChevronDown
                size={13}
                strokeWidth={2}
                aria-hidden="true"
                className={`opacity-70 transition-transform duration-200 ${
                  moreOpen ? "rotate-180 opacity-100" : ""
                }`}
              />
            </button>

            <AnimatePresence>
              {moreOpen && (
                <motion.div
                  key="more-menu-wrapper"
                  onMouseEnter={clearCloseTimer}
                  onMouseLeave={scheduleCloseMega}
                  initial={
                    reducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: -6, scale: 0.98 }
                  }
                  animate={
                    reducedMotion
                      ? { opacity: 1 }
                      : { opacity: 1, y: 0, scale: 1 }
                  }
                  exit={
                    reducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: -4, scale: 0.98 }
                  }
                  transition={{
                    duration: reducedMotion ? 0.05 : 0.16,
                    ease: MOTION.easeMotion,
                  }}
                  className="absolute right-0 top-full pt-2.5 z-30"
                >
                  <div
                    ref={moreMenuRef}
                    role="menu"
                    aria-label="More navigation links"
                    className={`min-w-[236px] rounded-2xl p-2 shadow-2xl backdrop-blur-xl ${
                      isDark
                        ? "bg-[#0A0C10]/96 text-white border border-white/15"
                        : "bg-white text-[#111C28] border border-black/10 ring-1 ring-black/5 shadow-[0_20px_48px_rgba(15,23,42,0.14)]"
                    }`}
                  >
                    {MORE_NAV_ITEMS.map((subItem) => {
                      const subActive =
                        pathname === subItem.href ||
                        Boolean(pathname?.startsWith(`${subItem.href}/`));
                      return (
                        <TransitionLink
                          key={subItem.label}
                          href={subItem.href}
                          role="menuitem"
                          onClick={() => closeAllMenus()}
                          className={`flex flex-col gap-0.5 rounded-xl px-3.5 py-2.5 transition-colors ${
                            subActive
                              ? isDark
                                ? "bg-white/[0.12] text-white"
                                : "bg-black/[0.06] text-[#111C28]"
                              : isDark
                              ? "text-white/90 hover:bg-white/[0.08] hover:text-white"
                              : "text-[#111C28] hover:bg-black/[0.045]"
                          }`}
                        >
                          <span className="text-[13px] font-medium uppercase tracking-[0.03em] leading-tight">
                            {subItem.label}
                          </span>
                          <span
                            className={`text-[11.5px] leading-snug ${
                              isDark ? "text-white/60" : "text-[#111C28]/60"
                            }`}
                          >
                            {subItem.description}
                          </span>
                        </TransitionLink>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </nav>
      </div>

      {/* Compact Multi-Column Mega Menu Dropdown (zero-flicker hover bridge) */}
      <AnimatePresence>
        {activeConfig && (
          <motion.div
            key="mega-menu-wrapper"
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleCloseMega}
            initial={
              reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }
            }
            animate={
              reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }
            }
            exit={
              reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }
            }
            transition={{
              duration: reducedMotion ? 0.05 : 0.16,
              ease: MOTION.easeMotion,
            }}
            className="pointer-events-auto mx-auto w-[95%] sm:w-[94%] pt-2"
          >
            <div
              ref={megaPanelRef}
              role="region"
              aria-label={`${activeConfig.label} navigation`}
              className={`rounded-[22px] sm:rounded-[26px] max-h-[calc(100svh-136px)] overflow-y-auto shadow-2xl backdrop-blur-xl ${
                isDark
                  ? "bg-[#0A0C10]/96 text-white border border-white/15 shadow-[0_24px_56px_rgba(0,0,0,0.62)]"
                  : "bg-white text-[#111C28] border border-black/10 ring-1 ring-black/5 shadow-[0_22px_50px_rgba(15,23,42,0.14)]"
              }`}
            >
              {renderMegaMenuBody(activeConfig, featuredProduct)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Sticky Desktop Category Menu (only when scrolled & compactMenuOpen) */}
      <AnimatePresence>
        {compactConfig && (
          <motion.div
            key="compact-menu-wrapper"
            id="compact-category-menu"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{
              duration: reducedMotion ? 0.01 : 0.2,
              ease: MOTION.easeMotion,
            }}
            className="hidden md:block pointer-events-auto mx-auto w-[95%] sm:w-[94%] pt-2"
          >
            <div
              ref={compactPanelRef}
              role="region"
              aria-label="Compact category navigation"
              className={`rounded-[22px] sm:rounded-[26px] max-h-[calc(100svh-110px)] overflow-y-auto shadow-2xl backdrop-blur-xl ${
                isDark
                  ? "bg-[#0A0C10]/96 text-white border border-white/15 shadow-[0_24px_56px_rgba(0,0,0,0.62)]"
                  : "bg-white text-[#111C28] border border-black/10 ring-1 ring-black/5 shadow-[0_22px_50px_rgba(15,23,42,0.14)]"
              }`}
            >
              {/* Top Category Switcher Strip */}
              <div
                className={`px-5 sm:px-7 lg:px-9 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                  isDark ? "border-white/12" : "border-black/8"
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {NAV_ITEMS.map((item) => {
                    if (item.megaKey) {
                      const selected = compactActiveTab === item.megaKey;
                      return (
                        <button
                          key={item.label}
                          type="button"
                          onMouseEnter={() =>
                            setCompactActiveTab(item.megaKey)
                          }
                          onClick={() => setCompactActiveTab(item.megaKey)}
                          className={`rounded-full px-3 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.04em] transition-colors cursor-pointer ${
                            selected
                              ? isDark
                                ? "bg-white text-black"
                                : "bg-[#111C28] text-white"
                              : isDark
                              ? "text-white/80 hover:bg-white/[0.08] hover:text-white"
                              : "text-[#111C28]/80 hover:bg-black/[0.05] hover:text-[#111C28]"
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    }
                    return (
                      <TransitionLink
                        key={item.label}
                        href={item.href}
                        onClick={() => closeAllMenus()}
                        className={`rounded-full px-3 py-1.5 text-[11.5px] font-medium uppercase tracking-[0.04em] transition-colors ${
                          isDark
                            ? "text-white/75 hover:bg-white/[0.08] hover:text-white"
                            : "text-[#111C28]/75 hover:bg-black/[0.05] hover:text-[#111C28]"
                        }`}
                      >
                        {item.label}
                      </TransitionLink>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  {MORE_NAV_ITEMS.map((m) => (
                    <TransitionLink
                      key={m.label}
                      href={m.href}
                      onClick={() => closeAllMenus()}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.04em] transition-colors ${
                        isDark
                          ? "text-white/70 hover:bg-white/[0.08] hover:text-white"
                          : "text-[#111C28]/70 hover:bg-black/[0.05] hover:text-[#111C28]"
                      }`}
                    >
                      {m.label}
                    </TransitionLink>
                  ))}
                </div>
              </div>

              {/* Active Category Multi-Column Grid + Spotlight */}
              {renderMegaMenuBody(compactConfig, compactFeaturedProduct)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Drawer with Expandable Accordion Navigation */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: "auto" }}
            exit={{ height: 0 }}
            transition={{
              duration: reducedMotion ? 0.05 : MOTION.durations.megaMenu,
              ease: MOTION.easeMotion,
            }}
            className={`pointer-events-auto md:hidden mx-auto w-[95%] sm:w-[94%] mt-2 rounded-3xl overflow-hidden shadow-2xl ${
              isDark
                ? "bg-black/95 text-white border border-white/18"
                : "bg-white text-[#111C28] border border-black/12 backdrop-blur-xl"
            }`}
          >
            <nav
              ref={mobileNavRef}
              id="mobile-navigation-drawer"
              aria-label="Mobile"
              className="px-4 py-4 max-h-[calc(100svh-145px)] overflow-y-auto flex flex-col gap-1"
            >
              {NAV_ITEMS.map((item) => {
                const megaConfig = item.megaKey
                  ? MEGA_MENUS[item.megaKey]
                  : null;
                const isExpanded =
                  item.megaKey !== null && mobileExpandedKey === item.megaKey;

                if (!megaConfig) {
                  return (
                    <TransitionLink
                      key={item.label}
                      href={item.href}
                      onClick={() => closeAllMenus()}
                      className={`py-2.5 px-1 min-h-[44px] border-b text-[16px] font-semibold tracking-[-0.01em] flex items-center justify-between ${
                        isDark ? "border-white/12" : "border-black/10"
                      }`}
                    >
                      <span>{item.label}</span>
                      <ArrowRight
                        size={15}
                        strokeWidth={1.8}
                        className="opacity-50"
                      />
                    </TransitionLink>
                  );
                }

                return (
                  <div
                    key={item.label}
                    className={`border-b ${
                      isDark ? "border-white/12" : "border-black/10"
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setMobileExpandedKey((prev) =>
                          prev === megaConfig.key ? null : megaConfig.key
                        )
                      }
                      className="w-full py-2.5 px-1 min-h-[44px] text-[16px] font-semibold tracking-[-0.01em] flex items-center justify-between text-left cursor-pointer"
                    >
                      <span>{item.label}</span>
                      <ChevronDown
                        size={17}
                        strokeWidth={1.9}
                        className={`opacity-65 transition-transform duration-200 ${
                          isExpanded ? "rotate-180 opacity-100" : ""
                        }`}
                      />
                    </button>

                    {isExpanded && (
                      <div className="pb-3.5 pt-1 px-1 space-y-3">
                        {/* View All + Optional Shortcut */}
                        <div className="flex flex-wrap gap-2">
                          <TransitionLink
                            href={megaConfig.href}
                            onClick={() => closeAllMenus()}
                            className={`inline-flex items-center gap-1 rounded-full px-3.5 min-h-[44px] text-[11px] font-semibold uppercase tracking-[0.04em] border ${
                              isDark
                                ? "border-white/25 text-white"
                                : "border-black/20 text-[#111C28]"
                            }`}
                          >
                            <span>{megaConfig.viewAllLabel}</span>
                            <ArrowRight size={12} strokeWidth={1.9} />
                          </TransitionLink>
                          {megaConfig.shortcut && (
                            <TransitionLink
                              href={megaConfig.shortcut.href}
                              onClick={() => closeAllMenus()}
                              className={`inline-flex items-center gap-1 rounded-full px-3.5 min-h-[44px] text-[11px] font-semibold uppercase tracking-[0.04em] ${
                                isDark
                                  ? "bg-white text-black"
                                  : "bg-[#111C28] text-white"
                              }`}
                            >
                              <Compass size={12} strokeWidth={1.9} />
                              <span>{megaConfig.shortcut.label}</span>
                            </TransitionLink>
                          )}
                        </div>

                        {/* Subcategory Groups */}
                        <div className="space-y-2.5">
                          {megaConfig.groups.map((group) => (
                            <div key={group.heading} className="space-y-1.5">
                              <p
                                className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${
                                  isDark ? "text-white/50" : "text-[#111C28]/50"
                                }`}
                              >
                                {group.heading}
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {group.links.map((link) => (
                                  <TransitionLink
                                    key={link.label}
                                    href={link.href}
                                    onClick={() => closeAllMenus()}
                                    className={`rounded-full px-3 py-2 min-h-[38px] inline-flex items-center text-[12px] font-medium transition-colors ${
                                      isDark
                                        ? "bg-white/[0.08] text-white/90"
                                        : "bg-[#F3F5F8] text-[#111C28]"
                                    }`}
                                  >
                                    {link.label}
                                  </TransitionLink>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Mobile Expandable More Accordion */}
              <div
                className={`border-b ${
                  isDark ? "border-white/12" : "border-black/10"
                }`}
              >
                <button
                  type="button"
                  aria-expanded={mobileExpandedKey === "more"}
                  onClick={() =>
                    setMobileExpandedKey((prev) =>
                      prev === "more" ? null : "more"
                    )
                  }
                  className="w-full py-2.5 px-1 min-h-[44px] text-[16px] font-semibold tracking-[-0.01em] flex items-center justify-between text-left cursor-pointer"
                >
                  <span>More</span>
                  <ChevronDown
                    size={17}
                    strokeWidth={1.9}
                    className={`opacity-65 transition-transform duration-200 ${
                      mobileExpandedKey === "more" ? "rotate-180 opacity-100" : ""
                    }`}
                  />
                </button>
                {mobileExpandedKey === "more" && (
                  <div className="pb-3 pt-1 px-1 grid grid-cols-2 gap-2">
                    {MORE_NAV_ITEMS.map((subItem) => (
                      <TransitionLink
                        key={subItem.label}
                        href={subItem.href}
                        onClick={() => closeAllMenus()}
                        className={`rounded-xl p-2.5 text-left ${
                          isDark ? "bg-white/[0.07]" : "bg-[#F3F5F8]"
                        }`}
                      >
                        <p className="text-[12.5px] font-semibold uppercase tracking-[0.03em]">
                          {subItem.label}
                        </p>
                        <p
                          className={`text-[11px] leading-snug mt-0.5 ${
                            isDark ? "text-white/60" : "text-[#111C28]/60"
                          }`}
                        >
                          {subItem.description}
                        </p>
                      </TransitionLink>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3">
                <TransitionLink
                  href="/racket-finder"
                  onClick={() => closeAllMenus()}
                  className="px-4 py-2.5 rounded-full border border-current/25 text-center type-label"
                >
                  Racket Finder
                </TransitionLink>
                <TransitionLink
                  href="/court-kit-builder"
                  onClick={() => closeAllMenus()}
                  className="px-4 py-2.5 rounded-full border border-current/25 text-center type-label"
                >
                  Court Kit Builder
                </TransitionLink>
              </div>
              <div className="flex flex-wrap items-center gap-5 pt-3 border-t border-current/15">
                <TransitionLink
                  href="/search"
                  onClick={() => closeAllMenus()}
                  className="type-label link-underline"
                >
                  Search
                </TransitionLink>
                <TransitionLink
                  href="/wishlist"
                  onClick={() => closeAllMenus()}
                  className="type-label link-underline"
                >
                  Wishlist ({wishlistCount})
                </TransitionLink>
                <TransitionLink
                  href="/account"
                  onClick={() => closeAllMenus()}
                  className="type-label link-underline"
                >
                  Account
                </TransitionLink>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
