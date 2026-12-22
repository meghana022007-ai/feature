"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  GitCompareArrows,
  Heart,
  ImageOff,
  Loader2,
  Pause,
  Play,
  ShoppingBag,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { MOTION } from "@/config/site";
import { formatINR, Product } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { SplitBlurText } from "@/components/reactbits/SplitBlurText";
import {
  getRunwayItems,
  resolveRunwayImage,
  RUNWAY_CATEGORIES,
  RunwayCategoryId,
  RunwayProductItem,
} from "@/components/runway/runwayData";
import {
  AssetBounds,
  AssetLoadStatus,
  computeRunwayCardFrame,
  disposeRunwayAssetCache,
  getCachedAssetStatus,
  loadAndMeasureAsset,
} from "@/components/runway/runwayAssets";
import { DeviceRenderTier, getDeviceRenderTier } from "@/lib/perf";

const ProductSpotlightModal = dynamic(
  () =>
    import("@/components/runway/ProductSpotlightModal").then(
      (m) => m.ProductSpotlightModal
    ),
  { ssr: false }
);

const CourtKitDialog = dynamic(
  () =>
    import("@/components/runway/CourtKitDialog").then((m) => m.CourtKitDialog),
  { ssr: false }
);

const ITEM_COUNT = 6;
const AUTOPLAY_MS = 3500;

function wrapIndex(idx: number, len = ITEM_COUNT): number {
  return ((idx % len) + len) % len;
}

function getDefaultSize(product: Product): string {
  const firstInStock = product.sizes.find((s) => s.inStock) ?? product.sizes[0];
  return firstInStock?.label ?? "Standard";
}

export interface CourtRunwaySectionProps {
  id?: string;
  theme?: "light" | "dark";
  eyebrow?: string;
  title?: string;
  description?: string;
  defaultCategory?: RunwayCategoryId;
  showCategoryTabs?: boolean;
}

export function CourtRunwaySection({
  id = "court-runway",
  theme = "dark",
  eyebrow = "",
  title = "Engineered for the Court.",
  description = "Explore badminton equipment built for every aspect of your game.",
  defaultCategory = "rackets",
  showCategoryTabs = true,
}: CourtRunwaySectionProps) {
  const isDark = theme === "dark";
  const {
    reducedMotion,
    lowPerf,
    addToBag,
    cartCount,
    wishlistSlugs,
    toggleWishlist,
    isCompared,
    toggleCompare,
    acquireScrollLock,
  } = useMotionContext();

  const [categoryId, setCategoryId] = useState<RunwayCategoryId>(defaultCategory);
  const [liveProducts, setLiveProducts] = useState<
    Array<{
      slug: string;
      name: string;
      brand: string;
      series: string;
      category: string;
      description?: string;
      pricePaise: number;
      compareAtPricePaise: number | null;
      inStock: boolean;
      images: string[];
      devImageTransform?: { rotateDeg: number; scale?: number; whiteLift?: boolean };
      badges?: string[];
      specs?: {
        weight?: string;
        balance?: string;
        flex?: string;
        level?: string;
        accessoryGroup?: string;
      };
      variants?: Array<{
        colourName?: string;
        colourHex?: string;
        sizeLabel?: string;
        inStock?: boolean;
      }>;
    }>
  >([]);

  useEffect(() => {
    let active = true;
    fetch("/api/products", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.products)) return;
        setLiveProducts(json.products);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const items = useMemo(() => {
    if (process.env.NEXT_PUBLIC_GITHUB_PAGES === "true") {
      return getRunwayItems(categoryId);
    }
    if (liveProducts.length === 0) return [];
    const targetPool = liveProducts.filter((p) => {
      if (categoryId === "rackets") return p.category === "racquets";
      if (categoryId === "footwear") return p.category === "shoes";
      return p.category === "bags" || p.category === "accessories" || p.category === "apparel";
    });
    const withImage = targetPool.filter((p) => Array.isArray(p.images) && Boolean(p.images[0]));
    // On the 3D runway stage, prioritize true transparent PNG cutouts (Hundred first for consistent
    // diagonal side angle & zero opaque white square boxes on the dark stage).
    const pngs = withImage.filter((p) => /\.png(\?|$)/i.test(p.images[0] || ""));
    const hundredPngs = pngs.filter((p) => p.brand.toLowerCase() === "hundred");
    const otherPngs = pngs.filter((p) => p.brand.toLowerCase() !== "hundred");
    const nonPngs = withImage.filter((p) => !/\.png(\?|$)/i.test(p.images[0] || ""));
    const prioritized = [...hundredPngs, ...otherPngs, ...nonPngs];
    const ordered = (prioritized.length > 0 ? prioritized : targetPool).slice(0, 6);

    return ordered.map((lp): RunwayProductItem => {
      const priceInr = lp.pricePaise / 100;
      const compareInr =
        lp.compareAtPricePaise && lp.compareAtPricePaise > lp.pricePaise
          ? lp.compareAtPricePaise / 100
          : undefined;
      const colourMap = new Map<string, string>();
      const sizeMap = new Map<string, boolean>();
      for (const v of lp.variants ?? []) {
        const cn = v.colourName || "Standard";
        if (!colourMap.has(cn)) colourMap.set(cn, v.colourHex || "#162332");
        const sl = v.sizeLabel || "Standard";
        sizeMap.set(sl, Boolean(sizeMap.get(sl) || v.inStock));
      }
      const colours =
        colourMap.size > 0
          ? Array.from(colourMap.entries()).map(([name, hex]) => ({ name, hex }))
          : [{ name: "Standard", hex: "#162332" }];
      const sizes =
        sizeMap.size > 0
          ? Array.from(sizeMap.entries()).map(([label, inStock]) => ({ label, inStock }))
          : [{ label: "Standard", inStock: Boolean(lp.inStock) }];
      const img = lp.images[0] ?? "";
      const prod: Product = {
        slug: lp.slug,
        name: lp.name,
        brand: lp.brand,
        series: lp.series || "",
        category:
          lp.category === "racquets" ||
          lp.category === "shoes" ||
          lp.category === "bags" ||
          lp.category === "apparel"
            ? lp.category
            : "accessories",
        description: lp.description || "",
        price: priceInr,
        compareAtPrice: compareInr,
        front: img,
        back: lp.images[1] ?? img,
        gallery: lp.images,
        colours,
        sizes,
        specs: {
          weight: lp.specs?.weight || "",
          balance: lp.specs?.balance || "",
          flex: lp.specs?.flex || "",
          level:
            lp.specs?.level === "Beginner" ||
            lp.specs?.level === "Intermediate" ||
            lp.specs?.level === "Advanced" ||
            lp.specs?.level === "Pro"
              ? lp.specs.level
              : "",
          accessoryGroup:
            lp.specs?.accessoryGroup === "Shuttles" ||
            lp.specs?.accessoryGroup === "Grips" ||
            lp.specs?.accessoryGroup === "Strings" ||
            lp.specs?.accessoryGroup === "Bands" ||
            lp.specs?.accessoryGroup === "Bottles"
              ? lp.specs.accessoryGroup
              : undefined,
        },
        theme: isDark ? "dark" : "light",
        badges: lp.badges ?? [],
        inStock: Boolean(lp.inStock),
      };
      return {
        product: prod,
        displayImage: img,
        backImage: lp.images[1] ?? img,
        categoryId,
        hotspots: [],
      };
    });
  }, [categoryId, isDark, liveProducts]);
  const activeCategory = useMemo(
    () =>
      RUNWAY_CATEGORIES.find((c) => c.id === categoryId) ?? RUNWAY_CATEGORIES[0],
    [categoryId]
  );

  // Single source of truth: selected product slug drives viewer, details panel, pricing & variants
  const [selectedSlug, setSelectedSlug] = useState<string>(
    () =>
      process.env.NEXT_PUBLIC_GITHUB_PAGES === "true"
        ? getRunwayItems(defaultCategory)[0]?.product.slug ?? ""
        : ""
  );
  const activeIndex = useMemo(() => {
    if (!items.length) return 0;
    const idx = items.findIndex((item) => item.product.slug === selectedSlug);
    return idx >= 0 ? idx : 0;
  }, [items, selectedSlug]);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isStageHovered, setIsStageHovered] = useState(false);
  const [isInView, setIsInView] = useState(false);
  const [isNearView, setIsNearView] = useState(false);
  const [renderTier, setRenderTier] = useState<DeviceRenderTier>("high");
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 760,
    height: 580,
  });

  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageSizeRef = useRef<{ width: number; height: number }>({
    width: 760,
    height: 580,
  });
  const inViewRef = useRef<boolean>(false);
  const wakeAnimRef = useRef<(() => void) | null>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const targetPosRef = useRef<number>(0);
  const currentPosRef = useRef<number>(0);
  const velocityRef = useRef<number>(0);
  const activeIndexRef = useRef<number>(0);
  const itemsRef = useRef<RunwayProductItem[]>(items);
  const pointerTiltRef = useRef<{ x: number; y: number; targetX: number; targetY: number }>({
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
  });

  // Drag state with directional intent lock so vertical page scroll never conflicts with 3D swipe
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startPos: number;
    lastX: number;
    moved: boolean;
    pointerType: string;
    axisLock: "none" | "x" | "y";
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startPos: 0,
    lastX: 0,
    moved: false,
    pointerType: "mouse",
    axisLock: "none",
  });
  const [isDraggingUI, setIsDraggingUI] = useState(false);

  // Selected variants per product slug
  const [colourBySlug, setColourBySlug] = useState<Record<string, number>>({});
  const [sizeBySlug, setSizeBySlug] = useState<Record<string, string>>({});

  // Async asset load status & bounding-box metrics keyed by image URL
  const [assetStateByUrl, setAssetStateByUrl] = useState<
    Record<string, { status: AssetLoadStatus; bounds: AssetBounds | null }>
  >({});
  const [failedThumbKeys, setFailedThumbKeys] = useState<Record<string, boolean>>({});

  // Popups & mobile sheet (store slug rather than stale snapshot)
  const [spotlightSlug, setSpotlightSlug] = useState<string | null>(null);
  const [spotlightSourceRect, setSpotlightSourceRect] = useState<DOMRect | null>(null);
  const [kitDialogOpen, setKitDialogOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const mobileSheetCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const releaseLock = acquireScrollLock();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const raf = window.requestAnimationFrame(() => {
      mobileSheetCloseRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      releaseLock();
      prevFocused?.focus?.();
    };
  }, [mobileSheetOpen, acquireScrollLock]);

  // Add to cart state
  const [detailAddStatus, setDetailAddStatus] = useState<"idle" | "adding" | "success">("idle");
  const [detailError, setDetailError] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const addResetTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  useEffect(() => {
    const tier = getDeviceRenderTier(reducedMotion, lowPerf);
    const raf = requestAnimationFrame(() => setRenderTier(tier));
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion, lowPerf]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (addResetTimerRef.current !== null) {
        window.clearTimeout(addResetTimerRef.current);
      }
      cardRefs.current = [];
      disposeRunwayAssetCache();
    };
  }, []);

  const activeItem = items[activeIndex] ?? items[0];
  const activeProduct = activeItem?.product;
  const spotlightItem = useMemo(
    () =>
      spotlightSlug
        ? items.find((item) => item.product.slug === spotlightSlug) ?? null
        : null,
    [items, spotlightSlug]
  );
  const activeColourIdx = activeProduct ? colourBySlug[activeProduct.slug] ?? 0 : 0;
  const activeSize = activeProduct
    ? sizeBySlug[activeProduct.slug] ?? getDefaultSize(activeProduct)
    : "";

  const clearAddFeedback = useCallback(() => {
    if (addResetTimerRef.current !== null) {
      window.clearTimeout(addResetTimerRef.current);
      addResetTimerRef.current = null;
    }
    setDetailAddStatus("idle");
    setDetailError("");
  }, []);

  // Preload & measure visual bounding box for every resolved asset in the active category
  const activeCategoryUrlsKey = useMemo(
    () =>
      items
        .map((item) => {
          const cIdx = colourBySlug[item.product.slug] ?? 0;
          return resolveRunwayImage(item.product, cIdx).front || item.displayImage;
        })
        .filter(Boolean)
        .join("|"),
    [items, colourBySlug]
  );

  useEffect(() => {
    if (!isNearView) return;
    let cancelled = false;
    const urls = activeCategoryUrlsKey ? activeCategoryUrlsKey.split("|") : [];

    urls.forEach((url) => {
      const cached = getCachedAssetStatus(url);
      if (cached.status !== "loading") return;
      void loadAndMeasureAsset(url).then((bounds) => {
        if (cancelled) return;
        setAssetStateByUrl((prev) => {
          const nextStatus: AssetLoadStatus = bounds ? "ready" : "error";
          const current = prev[url];
          if (current && current.status === nextStatus) return prev;
          return {
            ...prev,
            [url]: { status: nextStatus, bounds },
          };
        });
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeCategoryUrlsKey, isNearView]);

  // Synchronous category switch: clear stale modals/timers/unused asset caches & lock source of truth to slot 0
  const handleSelectCategory = useCallback(
    (nextCat: RunwayCategoryId) => {
      if (nextCat === categoryId) return;
      const nextItems = getRunwayItems(nextCat);
      const keepUrls = new Set(
        nextItems
          .map((it) => resolveRunwayImage(it.product, 0).front || it.displayImage)
          .filter(Boolean)
      );
      disposeRunwayAssetCache(keepUrls);
      setAssetStateByUrl((prev) => {
        const next: typeof prev = {};
        for (const u of keepUrls) {
          if (prev[u]) next[u] = prev[u];
        }
        return next;
      });
      const firstSlug = nextItems[0]?.product.slug ?? "";
      targetPosRef.current = 0;
      currentPosRef.current = 0;
      velocityRef.current = 0;
      activeIndexRef.current = 0;
      cardRefs.current = [];
      setCategoryId(nextCat);
      setSelectedSlug(firstSlug);
      setSpotlightSlug(null);
      setMobileSheetOpen(false);
      clearAddFeedback();
      wakeAnimRef.current?.();
    },
    [categoryId, clearAddFeedback]
  );

  const stepRing = useCallback(
    (delta: number) => {
      const currentItems = itemsRef.current;
      if (!currentItems.length) return;
      const nextIdx = wrapIndex(activeIndexRef.current + delta, currentItems.length);
      activeIndexRef.current = nextIdx;
      const nextSlug = currentItems[nextIdx]?.product.slug;
      if (nextSlug) {
        setSelectedSlug(nextSlug);
      }
      targetPosRef.current += delta;
      clearAddFeedback();
      wakeAnimRef.current?.();
    },
    [clearAddFeedback]
  );

  const goToSlot = useCallback(
    (targetSlot: number) => {
      const currentItems = itemsRef.current;
      if (!currentItems.length) return;
      const clampedSlot = wrapIndex(targetSlot, currentItems.length);
      const curr = targetPosRef.current;
      const currMod = wrapIndex(Math.round(curr), currentItems.length);
      let diff = clampedSlot - currMod;
      if (diff > currentItems.length / 2) diff -= currentItems.length;
      if (diff < -currentItems.length / 2) diff += currentItems.length;
      targetPosRef.current = Math.round(curr) + diff;
      activeIndexRef.current = clampedSlot;
      const nextSlug = currentItems[clampedSlot]?.product.slug;
      if (nextSlug) {
        setSelectedSlug(nextSlug);
      }
      clearAddFeedback();
      wakeAnimRef.current?.();
    },
    [clearAddFeedback]
  );

  // Track both near-viewport hydration (deferring 3D assets until scrolled near) and strict viewport playback
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === "undefined") {
      inViewRef.current = true;
      const raf = requestAnimationFrame(() => {
        setIsNearView(true);
        setIsInView(true);
      });
      return () => cancelAnimationFrame(raf);
    }

    const rect = section.getBoundingClientRect();
    const initialNear =
      window.location.hash === `#${id}` ||
      (rect.top < window.innerHeight + 650 && rect.bottom > -650);
    const initialVisible = rect.top < window.innerHeight + 220 && rect.bottom > -220;
    inViewRef.current = initialVisible;
    if (initialNear || initialVisible) {
      requestAnimationFrame(() => {
        if (initialNear) setIsNearView(true);
        if (initialVisible) setIsInView(true);
      });
    }

    const nearIo = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNearView(true);
          nearIo.disconnect();
        }
      },
      { rootMargin: "650px 0px" }
    );
    nearIo.observe(section);

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        inViewRef.current = visible;
        setIsInView(visible);
        if (visible) {
          setIsNearView(true);
          wakeAnimRef.current?.();
        }
      },
      { rootMargin: "220px 0px" }
    );
    io.observe(section);
    return () => {
      nearIo.disconnect();
      io.disconnect();
    };
  }, [id]);

  // Measure live stage dimensions (width + height) on mount and resize
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const syncSize = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      stageSizeRef.current = { width: w, height: h };
      setStageSize((prev) =>
        Math.abs(prev.width - w) < 1 && Math.abs(prev.height - h) < 1
          ? prev
          : { width: w, height: h }
      );
      wakeAnimRef.current?.();
    };
    syncSize(stage.clientWidth || 760, stage.clientHeight || 580);

    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        syncSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    ro.observe(stage);
    return () => ro.disconnect();
  }, [categoryId]);

  // Autoplay only when section is visible in viewport
  useEffect(() => {
    if (
      !isInView ||
      !isPlaying ||
      isStageHovered ||
      isDraggingUI ||
      Boolean(spotlightSlug) ||
      kitDialogOpen ||
      mobileSheetOpen ||
      reducedMotion
    ) {
      return;
    }

    const interval = window.setInterval(() => {
      stepRing(1);
    }, AUTOPLAY_MS);

    return () => window.clearInterval(interval);
  }, [
    isInView,
    isPlaying,
    isStageHovered,
    isDraggingUI,
    spotlightSlug,
    kitDialogOpen,
    mobileSheetOpen,
    reducedMotion,
    stepRing,
  ]);

  // Synchronous pre-paint layout & demand-driven 60fps-normalized 3D ring physics
  useLayoutEffect(() => {
    itemsRef.current = items;
    cardRefs.current.length = items.length;
    if (!isNearView || renderTier === "static") {
      return;
    }

    let rafId = 0;
    let running = false;
    let lastTime = performance.now();

    const applyTransforms = (now: number) => {
      rafId = 0;
      const dt = Math.min(2.5, Math.max(0.25, (now - lastTime) / 16.6667));
      lastTime = now;

      const count = Math.max(1, items.length);
      const { width: stageWidth, height: stageHeight } = stageSizeRef.current;
      const isCompact = stageWidth < 640;
      const maxCardHalfW = (isCompact ? 112 : 176) * 0.84;
      const safeMaxRadius = Math.max(82, stageWidth / 2 - maxCardHalfW - 14);
      const radiusX = isCompact
        ? Math.min(stageWidth * 0.32, safeMaxRadius)
        : Math.min(340, stageWidth * 0.36, safeMaxRadius);

      if (reducedMotion || !inViewRef.current) {
        currentPosRef.current = targetPosRef.current;
        velocityRef.current = 0;
        pointerTiltRef.current.x = 0;
        pointerTiltRef.current.y = 0;
      } else {
        const stiffness = 0.165;
        const damping = Math.pow(0.76, dt);
        const force = (targetPosRef.current - currentPosRef.current) * stiffness * dt;
        velocityRef.current = (velocityRef.current + force) * damping;
        currentPosRef.current += velocityRef.current * dt;

        if (renderTier === "high") {
          const tiltStep = 1 - Math.pow(0.88, dt);
          pointerTiltRef.current.x +=
            (pointerTiltRef.current.targetX - pointerTiltRef.current.x) * tiltStep;
          pointerTiltRef.current.y +=
            (pointerTiltRef.current.targetY - pointerTiltRef.current.y) * tiltStep;
        } else {
          pointerTiltRef.current.x = 0;
          pointerTiltRef.current.y = 0;
        }
      }

      const maxBackLift = Math.min(16, Math.max(6, (stageHeight - 400) * 0.08));

      const posDiff = Math.abs(targetPosRef.current - currentPosRef.current);
      const tiltDiff =
        renderTier === "high"
          ? Math.abs(pointerTiltRef.current.targetX - pointerTiltRef.current.x) +
            Math.abs(pointerTiltRef.current.targetY - pointerTiltRef.current.y)
          : 0;
      const settled =
        reducedMotion ||
        !inViewRef.current ||
        (posDiff < 0.0006 && Math.abs(velocityRef.current) < 0.0006 && tiltDiff < 0.002);

      for (let i = 0; i < count; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;

        let delta = (i - currentPosRef.current) % count;
        if (delta > count / 2) delta -= count;
        if (delta < -count / 2) delta += count;
        if (delta > count / 2) delta -= count;

        const angle = delta * ((Math.PI * 2) / count);
        const x = Math.sin(angle) * radiusX;
        const cosZ = Math.cos(angle);
        const depthNorm = (cosZ + 1) / 2;

        const scale = 0.50 + 0.54 * depthNorm;
        const opacity = 0.22 + 0.78 * Math.pow(depthNorm, 1.3);
        const yOffset = (1 - depthNorm) * -maxBackLift;
        const rotateY =
          -Math.sin(angle) * 20 +
          (renderTier === "high" && depthNorm > 0.88 ? pointerTiltRef.current.x * 7 : 0);
        const rotateX =
          renderTier === "high" && depthNorm > 0.88 ? -pointerTiltRef.current.y * 5 : 0;
        const blurPx =
          renderTier !== "high" || isCompact ? 0 : Math.max(0, (1 - depthNorm) * 4.2);
        const zIndex = Math.round(depthNorm * 40);

        el.style.transform = `translate3d(calc(-50% + ${x.toFixed(2)}px), calc(-50% + ${yOffset.toFixed(2)}px), ${(cosZ * 165).toFixed(1)}px) scale(${scale.toFixed(4)}) rotateY(${rotateY.toFixed(2)}deg) rotateX(${rotateX.toFixed(2)}deg)`;
        el.style.opacity = opacity.toFixed(3);
        el.style.filter = blurPx > 0.25 ? `blur(${blurPx.toFixed(2)}px)` : "none";
        el.style.zIndex = String(zIndex);
        el.style.willChange = settled ? "auto" : "transform, opacity";
      }

      if (!settled && document.visibilityState === "visible") {
        rafId = window.requestAnimationFrame(applyTransforms);
      } else {
        running = false;
      }
    };

    const wake = () => {
      if (!running && document.visibilityState === "visible") {
        running = true;
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(applyTransforms);
      }
    };

    wakeAnimRef.current = wake;
    applyTransforms(performance.now());

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && inViewRef.current) {
        wake();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      wakeAnimRef.current = null;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [items, categoryId, stageSize.width, stageSize.height, reducedMotion, lowPerf, isNearView, renderTier]);

  // Sync ref when activeIndex updates cleanly outside rAF
  useLayoutEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  // Pointer drag / swipe handlers
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button[data-ring-control]")) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startPos: targetPosRef.current,
      lastX: e.clientX,
      moved: false,
      pointerType: e.pointerType || "mouse",
      axisLock: e.pointerType === "mouse" ? "x" : "none",
    };
    if (e.pointerType === "mouse") {
      setIsDraggingUI(true);
    }
    wakeAnimRef.current?.();
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (stage && !reducedMotion && e.pointerType === "mouse") {
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      pointerTiltRef.current.targetX = Math.max(-1, Math.min(1, nx));
      pointerTiltRef.current.targetY = Math.max(-1, Math.min(1, ny));
      wakeAnimRef.current?.();
    }

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;

    if (dragRef.current.axisLock === "none") {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
        // User is scrolling vertically on touch: yield immediately to native page scroll
        dragRef.current.active = false;
        dragRef.current.axisLock = "y";
        setIsDraggingUI(false);
        targetPosRef.current = Math.round(dragRef.current.startPos);
        wakeAnimRef.current?.();
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) {
        dragRef.current.axisLock = "x";
        setIsDraggingUI(true);
      } else {
        return;
      }
    }

    if (dragRef.current.axisLock === "y") return;
    if (Math.abs(dx) > 6) {
      dragRef.current.moved = true;
    }
    dragRef.current.lastX = e.clientX;
    targetPosRef.current = dragRef.current.startPos - dx / 185;
    const dragSlot = wrapIndex(Math.round(targetPosRef.current), items.length);
    const dragSlug = items[dragSlot]?.product.slug;
    if (dragSlug && dragSlug !== selectedSlug) {
      setSelectedSlug(dragSlug);
    }
    wakeAnimRef.current?.();
  };

  const handleStagePointerUp = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDraggingUI(false);
    targetPosRef.current = Math.round(targetPosRef.current);
    const snapSlot = wrapIndex(Math.round(targetPosRef.current), items.length);
    const snapSlug = items[snapSlot]?.product.slug;
    if (snapSlug) {
      setSelectedSlug(snapSlug);
    }
    wakeAnimRef.current?.();
  };

  const handleStagePointerLeave = () => {
    setIsStageHovered(false);
    pointerTiltRef.current.targetX = 0;
    pointerTiltRef.current.targetY = 0;
    if (dragRef.current.active) {
      handleStagePointerUp();
    }
  };

  const openSpotlightFor = (idx: number) => {
    if (dragRef.current.moved) return;
    const targetItem = items[idx];
    if (!targetItem) return;
    if (targetItem.product.slug !== selectedSlug) {
      goToSlot(idx);
      return;
    }
    const cardEl = cardRefs.current[idx];
    setSpotlightSourceRect(cardEl ? cardEl.getBoundingClientRect() : null);
    setSpotlightSlug(targetItem.product.slug);
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      stepRing(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepRing(-1);
    } else if (e.key === "Enter" || e.key === " ") {
      if ((e.target as HTMLElement) === stageRef.current) {
        e.preventDefault();
        openSpotlightFor(activeIndex);
      }
    }
  };

  // Add active product deterministically from Single Source of Truth (zero timer closure drift)
  const handleDetailAddToCart = () => {
    if (!activeProduct) return;
    if (
      activeProduct.badges.includes("PREVIEW · DRAFT") ||
      activeProduct.badges.includes("IN-STORE ONLY")
    ) {
      setDetailError(
        activeProduct.badges.includes("IN-STORE ONLY")
          ? "This item is currently available in-store only."
          : "Draft preview items are not purchasable."
      );
      return;
    }
    const sizeObj =
      activeProduct.sizes.find((s) => s.label === activeSize) ??
      activeProduct.sizes[0];
    if (!activeProduct.inStock || !sizeObj?.inStock) {
      setDetailError("Selected variant is currently unavailable.");
      return;
    }
    setDetailError("");

    const colourObj = activeProduct.colours[activeColourIdx] ?? activeProduct.colours[0];
    const resolved = resolveRunwayImage(activeProduct, activeColourIdx);

    addToBag({
      slug: activeProduct.slug,
      name: activeProduct.name,
      brand: activeProduct.brand,
      price: activeProduct.price,
      image: resolved.front || activeItem.displayImage,
      size: sizeObj.label,
      colour: colourObj?.name ?? "Standard",
      quantity: 1,
    });
    setDetailAddStatus("success");
    showToast(`Added ${activeProduct.name} (${sizeObj.label}) to Your Court Kit`);
    if (addResetTimerRef.current !== null) {
      window.clearTimeout(addResetTimerRef.current);
    }
    addResetTimerRef.current = window.setTimeout(() => {
      setDetailAddStatus("idle");
      addResetTimerRef.current = null;
    }, 1600);
  };

  if (!activeProduct) return null;

  const activeResolved = resolveRunwayImage(activeProduct, activeColourIdx);
  const activeSizeObj =
    activeProduct.sizes.find((s) => s.label === activeSize) ??
    activeProduct.sizes[0];
  const isActiveDraftPreview = activeProduct.badges.includes("PREVIEW · DRAFT");
  const isActiveShowcaseOnly = activeProduct.badges.includes("IN-STORE ONLY");
  const isActiveAvailable =
    !isActiveDraftPreview &&
    !isActiveShowcaseOnly &&
    activeProduct.inStock &&
    (activeSizeObj ? activeSizeObj.inStock : true);

  return (
    <section
      ref={sectionRef}
      id={id}
      data-theme={theme}
      className={`relative w-full overflow-hidden scroll-mt-24 section-band ${isDark
        ? "bg-[var(--brand-dark-bg)] text-white"
        : "bg-[var(--brand-surface-white)] text-[var(--brand-ink)] border-t border-[var(--brand-border-light)]"
        }`}
    >
      {/* Clean studio lighting on matte graphite (or subtle light background grid for light bands) */}
      {isDark ? (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 75% 60% at 38% 45%, rgba(255,255,255,0.08) 0%, rgba(36,42,50,0.45) 48%, rgba(21,25,30,0.92) 100%)",
          }}
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none studio-grid-light opacity-50"
        />
      )}

      <div className="site-container relative z-10">
        {/* Top Editorial Header & Category Selectors */}
        <div
          className={`flex flex-col gap-5 pb-6 border-b ${isDark ? "border-white/10" : "border-black/10"
            }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl">
              {eyebrow && (
                <span
                  className={`section-eyebrow block mb-2 ${isDark ? "!text-[var(--brand-dark-text-subtle)]" : ""
                    }`}
                >
                  {eyebrow}
                </span>
              )}
              <SplitBlurText
                text={title}
                as="h2"
                className={`section-title ${isDark ? "text-white" : "text-[var(--brand-ink)]"}`}
              />
              <p
                className={`section-subtitle mt-3 max-w-xl ${isDark ? "!text-[var(--brand-dark-text-muted)]" : ""
                  }`}
              >
                {description}
              </p>
            </div>

            {/* Your Court Kit Trigger */}
            <div className="flex items-center gap-3 self-start lg:self-end">
              <button
                type="button"
                onClick={() => setKitDialogOpen(true)}
                className={`h-11 px-5 rounded-full border transition-colors inline-flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.1em] ${isDark
                  ? "border-white/18 bg-[#252B33] text-white hover:bg-white hover:text-[#111C28]"
                  : "border-black bg-white text-black hover:bg-black hover:text-white"
                  }`}
              >
                <ShoppingBag size={15} />
                <span>Your Court Kit</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${isDark ? "bg-white text-[#111C28]" : "bg-black text-white"
                    }`}
                >
                  {cartCount}
                </span>
              </button>
            </div>
          </div>

          {/* 3 Category Selectors */}
          {showCategoryTabs ? (
            <div
              role="tablist"
              aria-label="Equipment categories"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                {RUNWAY_CATEGORIES.map((cat) => {
                  const selected = cat.id === categoryId;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => handleSelectCategory(cat.id)}
                      className={`h-10 sm:h-11 px-5 sm:px-6 rounded-full border text-xs font-semibold uppercase tracking-[0.1em] transition-all duration-300 ${selected
                        ? isDark
                          ? "bg-white text-[#111C28] border-white shadow-sm"
                          : "bg-[#162332] text-white border-[#162332]"
                        : isDark
                          ? "bg-[#232830]/80 text-white/75 border-white/15 hover:border-white/40 hover:text-white"
                          : "bg-white text-black/75 border-black/20 hover:border-black hover:text-black"
                        }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <span
                className={`text-xs font-medium hidden md:inline ${isDark ? "text-white/55" : "text-black/55"
                  }`}
              >
                {activeCategory.tagline}
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-4">
              <span
                className={`text-xs font-semibold uppercase tracking-[0.14em] ${isDark ? "text-white/60" : "text-black/60"
                  }`}
              >
                {activeCategory.label}
              </span>
              <span
                className={`text-xs font-medium hidden sm:inline ${isDark ? "text-white/50" : "text-black/55"
                  }`}
              >
                {activeCategory.tagline}
              </span>
            </div>
          )}
        </div>

        {/* Main Split Exhibition: 65:35 Equal-Height Shared Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] gap-6 pt-6 lg:pt-8 items-stretch">
          {/* Left (65%): 6-Position 3D Rotating Ring */}
          <div className="min-w-0 flex flex-col">
            <div
              ref={stageRef}
              tabIndex={0}
              role="region"
              aria-roledescription="3D product ring"
              aria-label={`${activeCategory.label} 3D showcase`}
              data-cursor="drag"
              onKeyDown={handleStageKeyDown}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerLeave={handleStagePointerLeave}
              onMouseEnter={() => setIsStageHovered(true)}
              className={`relative w-full h-[480px] sm:h-[530px] lg:h-[580px] rounded-[24px] sm:rounded-[32px] border overflow-hidden select-none touch-pan-y cursor-grab active:cursor-grabbing ${isDark
                ? "border-white/10 bg-gradient-to-b from-[#2A3038] via-[#21262D] to-[#171B20] focus-visible:outline-white shadow-[0_24px_60px_rgba(0,0,0,0.28)]"
                : "border-black/12 bg-gradient-to-b from-[#F9FAFB] via-[#FFFFFF] to-[#F1F3F6] focus-visible:outline-black"
                }`}
              style={{ perspective: "1200px" }}
            >
              {/* Architectural studio key light + rim glow behind active frame */}
              {isDark ? (
                <>
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        "radial-gradient(ellipse 68% 72% at 50% 40%, rgba(255,255,255,0.16) 0%, rgba(226,232,240,0.06) 40%, rgba(23,27,32,0) 76%)",
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 w-[320px] sm:w-[420px] h-[360px] rounded-full pointer-events-none"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0) 70%)",
                    }}
                  />
                </>
              ) : (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      "radial-gradient(ellipse 62% 72% at 50% 35%, rgba(255,255,255,0.9) 0%, rgba(241,243,247,0.35) 55%, rgba(0,0,0,0.04) 100%)",
                  }}
                />
              )}
              {/* Grounded pedestal reflection */}
              <div
                aria-hidden="true"
                className="absolute left-1/2 bottom-9 -translate-x-1/2 w-[68%] h-[46px] rounded-full pointer-events-none"
                style={{
                  background: isDark
                    ? "radial-gradient(ellipse at center, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.03) 45%, rgba(0,0,0,0) 75%)"
                    : "radial-gradient(ellipse at center, rgba(0,0,0,0.16) 0%, rgba(0,0,0,0.04) 45%, rgba(0,0,0,0) 75%)",
                }}
              />

              {/* Top Interactive Discovery Bar */}
              <div className="relative z-40 flex items-center justify-between px-5 sm:px-7 pt-5 pointer-events-none">
                <span
                  className={`inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full backdrop-blur-sm border ${isDark
                    ? "bg-[#181C21]/70 border-white/12 text-white/75"
                    : "bg-white/80 border-black/10 text-black/65"
                    }`}
                >
                  Drag to rotate · Click to focus
                </span>
                <span
                  className={`text-xs font-medium hidden sm:inline ${isDark ? "text-white/55" : "text-black/55"
                    }`}
                >
                  {activeProduct.brand} · {activeProduct.name}
                </span>
              </div>

              {/* 3D Ring Cards (deferred until near viewport; falls back cleanly to centered active card in static tier) */}
              {isNearView ? (
                <div
                  key={categoryId}
                  className="absolute inset-0"
                  style={renderTier === "static" ? undefined : { transformStyle: "preserve-3d" }}
                >
                  {items.map((item, idx) => {
                    const isCenter = idx === activeIndex;
                    if (renderTier === "static" && !isCenter) return null;

                    const count = Math.max(1, items.length);
                    let ringDist = Math.abs(idx - activeIndex);
                    if (ringDist > count / 2) ringDist = count - ringDist;
                    const isImmediateNeighbor = ringDist <= 1;

                    const cIdx = colourBySlug[item.product.slug] ?? 0;
                    const imgSrc =
                      resolveRunwayImage(item.product, cIdx).front ||
                      item.displayImage;
                    const cached = getCachedAssetStatus(imgSrc);
                    const tracked = assetStateByUrl[imgSrc];
                    const assetStatus =
                      !imgSrc
                        ? "error"
                        : cached.status !== "loading"
                          ? cached.status
                          : tracked?.status ?? "loading";
                    const assetBounds = cached.bounds ?? tracked?.bounds ?? null;
                    const frame = computeRunwayCardFrame({
                      stageWidth: stageSize.width,
                      stageHeight: stageSize.height,
                      categoryId,
                      productCategory: item.product.category,
                      bounds: assetBounds,
                    });
                    const isRacket = item.product.category === "racquets";

                    return (
                      <button
                        key={`${categoryId}:${item.product.slug}`}
                        ref={(el) => {
                          cardRefs.current[idx] = el;
                        }}
                        type="button"
                        onClick={() => openSpotlightFor(idx)}
                        data-cursor={isCenter ? "view" : "drag"}
                        data-product-slug={item.product.slug}
                        aria-label={
                          isCenter
                            ? `View Product: ${item.product.name}`
                            : `Focus ${item.product.name}`
                        }
                        className="absolute left-1/2 top-1/2 flex flex-col items-center justify-center bg-transparent border-0 p-0 cursor-pointer focus:outline-none"
                        style={{
                          width: `${frame.boxWidth}px`,
                          height: `${frame.boxHeight}px`,
                          ...(renderTier === "static"
                            ? { transform: "translate(-50%, -50%)", zIndex: 20 }
                            : { transformStyle: "preserve-3d" }),
                        }}
                      >
                        {assetStatus === "error" || !imgSrc ? (
                          <div
                            className={`w-full h-full rounded-2xl border flex flex-col items-center justify-center gap-2 p-4 text-center ${isDark
                              ? "border-white/15 bg-[#262C35]/90 text-white/80"
                              : "border-black/15 bg-white/95 text-black/80"
                              }`}
                          >
                            <ImageOff size={22} className="opacity-60" />
                            <span className="text-[11px] font-semibold uppercase tracking-[0.12em]">
                              {item.product.brand}
                            </span>
                            <span className="text-xs font-medium leading-snug line-clamp-2">
                              {item.product.name}
                            </span>
                          </div>
                        ) : (
                          <div
                            className="relative w-full h-full flex items-center justify-center"
                            style={{
                              transform: `translate(${frame.offsetXPercent}%, ${frame.offsetYPercent}%)`,
                            }}
                          >
                            {assetStatus === "loading" && (
                              <div
                                aria-label="Loading model"
                                className="absolute inset-0 flex items-center justify-center pointer-events-none"
                              >
                                <Loader2
                                  size={22}
                                  className={`animate-spin ${isDark ? "text-white/55" : "text-black/45"
                                    }`}
                                />
                              </div>
                            )}
                            <Image
                              key={`${item.product.slug}:${imgSrc}`}
                              src={imgSrc}
                              unoptimized={/^https?:\/\//i.test(imgSrc)}
                              alt={`${item.product.brand} ${item.product.name} — ${item.product.specs.weight} ${item.product.specs.balance}`}
                              width={isRacket ? 520 : 440}
                              height={isRacket ? 680 : 440}
                              sizes={`${Math.max(180, frame.boxWidth)}px`}
                              quality={85}
                              draggable={false}
                              loading={isImmediateNeighbor ? "eager" : "lazy"}
                              onError={() => {
                                setAssetStateByUrl((prev) => ({
                                  ...prev,
                                  [imgSrc]: { status: "error", bounds: null },
                                }));
                              }}
                              className={`max-h-full max-w-full w-auto h-auto object-contain pointer-events-none transition-opacity duration-200 ${assetStatus === "loading" ? "opacity-0" : "opacity-100"
                                } ${!isDark ? "mix-blend-multiply" : ""} ${renderTier === "static"
                                  ? ""
                                  : isDark
                                    ? "drop-shadow-[0_26px_32px_rgba(0,0,0,0.75)]"
                                    : "drop-shadow-[0_22px_26px_rgba(0,0,0,0.22)]"
                                }`}
                              style={
                                (() => {
                                  const match = liveProducts.find((lp) => lp.slug === item.product.slug);
                                  const tf = match?.devImageTransform;
                                  if (!tf) return undefined;
                                  return {
                                    transform: `${tf.rotateDeg ? `rotate(${tf.rotateDeg}deg) ` : ""}scale(${tf.scale ?? 1})`,
                                  };
                                })()
                              }
                            />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center pointer-events-none"
                >
                  <div
                    className={`w-48 h-64 rounded-3xl border ${isDark
                      ? "border-white/8 bg-white/[0.02]"
                      : "border-black/8 bg-black/[0.02]"
                      }`}
                  />
                </div>
              )}

              {/* Bottom Ring Controls: Prev/Next + Play/Pause + Position Selector */}
              <div className="absolute bottom-5 left-5 right-5 z-40 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-ring-control
                    onClick={() => stepRing(-1)}
                    aria-label="Previous racket"
                    className={`w-11 h-11 lg:w-10 lg:h-10 rounded-full border transition-colors flex items-center justify-center backdrop-blur-sm ${isDark
                      ? "border-white/20 bg-[#181C21]/85 text-white hover:bg-white hover:text-[#111C28]"
                      : "border-black/25 bg-white/95 text-black hover:bg-black hover:text-white"
                      }`}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    data-ring-control
                    onClick={() => stepRing(1)}
                    aria-label="Next racket"
                    className={`w-11 h-11 lg:w-10 lg:h-10 rounded-full border transition-colors flex items-center justify-center backdrop-blur-sm ${isDark
                      ? "border-white/20 bg-[#181C21]/85 text-white hover:bg-white hover:text-[#111C28]"
                      : "border-black/25 bg-white/95 text-black hover:bg-black hover:text-white"
                      }`}
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    data-ring-control
                    onClick={() => setIsPlaying((p) => !p)}
                    aria-label={isPlaying ? "Pause rotation" : "Auto-rotate showcase"}
                    className={`h-11 lg:h-10 px-3.5 rounded-full border transition-colors inline-flex items-center gap-1.5 text-xs font-medium backdrop-blur-sm ${isDark
                      ? "border-white/20 bg-[#181C21]/85 text-white/90 hover:bg-white hover:text-[#111C28]"
                      : "border-black/25 bg-white/95 text-black hover:bg-black hover:text-white"
                      }`}
                  >
                    {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                    <span className="hidden sm:inline">
                      {isPlaying ? "Pause" : "Spin"}
                    </span>
                  </button>
                </div>

                {/* Position Dots (WCAG >= 24x24px touch target) */}
                <div
                  role="tablist"
                  aria-label="Showcase products"
                  className={`flex items-center gap-0.5 border rounded-full px-2 py-0.5 backdrop-blur-sm ${isDark
                    ? "bg-[#181C21]/85 border-white/15"
                    : "bg-white/95 border-black/15"
                    }`}
                >
                  {items.map((item, idx) => {
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={item.product.slug}
                        type="button"
                        data-ring-control
                        role="tab"
                        aria-selected={active}
                        aria-label={`Select ${item.product.name}`}
                        onClick={() => goToSlot(idx)}
                        className="min-w-[26px] min-h-[28px] px-1.5 py-2 flex items-center justify-center cursor-pointer"
                      >
                        <span
                          className={`h-1.5 rounded-full transition-all duration-300 block ${active
                            ? isDark
                              ? "w-6 sm:w-7 bg-white"
                              : "w-6 sm:w-7 bg-[#162332]"
                            : isDark
                              ? "w-2 bg-white/30 hover:bg-white/60"
                              : "w-2 bg-black/25 hover:bg-black/60"
                            }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Right (35%): Compact Equal-Height Product Details Card */}
          <div
            className={`min-w-0 lg:h-[580px] rounded-[24px] sm:rounded-[32px] border p-5 flex flex-col justify-between ${isDark
              ? "border-white/10 bg-[#232830] shadow-[0_24px_60px_rgba(0,0,0,0.24)]"
              : "border-black/12 bg-white shadow-[0_12px_36px_rgba(0,0,0,0.04)]"
              }`}
          >
            <div className="flex flex-col gap-3 min-h-0">
              {/* Panel Header */}
              <div
                className={`flex items-center justify-between border-b pb-3 ${isDark ? "border-white/10" : "border-black/10"
                  }`}
              >
                <span
                  className={`text-xs font-semibold uppercase tracking-[0.12em] px-2.5 py-0.5 rounded-full border ${isActiveAvailable
                    ? isDark
                      ? "border-emerald-400/35 text-emerald-300 bg-emerald-500/10"
                      : "border-emerald-600/35 text-emerald-700 bg-emerald-50"
                    : isDark
                      ? "border-red-400/35 text-red-300 bg-red-500/10"
                      : "border-red-600/35 text-red-700 bg-red-50"
                    }`}
                >
                  {isActiveShowcaseOnly
                    ? "In-Store Only"
                    : isActiveDraftPreview
                    ? "Preview Only"
                    : isActiveAvailable
                    ? "In Stock"
                    : "Out of Stock"}
                </span>

                <button
                  type="button"
                  onClick={() => toggleWishlist(activeProduct.slug)}
                  aria-label={
                    wishlistSlugs.includes(activeProduct.slug)
                      ? `Remove ${activeProduct.name} from wishlist`
                      : `Save ${activeProduct.name} to wishlist`
                  }
                  className={`w-11 h-11 lg:w-8 lg:h-8 rounded-full border flex items-center justify-center transition-colors ${wishlistSlugs.includes(activeProduct.slug)
                    ? isDark
                      ? "bg-white text-[#111C28] border-white"
                      : "bg-[#162332] text-white border-[#162332]"
                    : isDark
                      ? "border-white/15 bg-white/[0.04] text-white/75 hover:text-white hover:border-white/40"
                      : "border-black/15 bg-[#F8F9FB] text-black/65 hover:text-black hover:border-black"
                    }`}
                >
                  <Heart
                    size={14}
                    className={
                      wishlistSlugs.includes(activeProduct.slug) ? "fill-current" : ""
                    }
                  />
                </button>
              </div>

              {/* Thumbnail + Brand + Name + Price */}
              <div className="flex items-center gap-3.5">
                <div
                  className={`w-20 h-[88px] rounded-2xl border p-2 flex items-center justify-center shrink-0 overflow-hidden ${isDark
                    ? "bg-[#2C323B] border-white/10"
                    : "bg-[#F6F7F9] border-black/10"
                    }`}
                >
                  {(() => {
                    const thumbSrc = activeResolved.front || activeItem.displayImage;
                    const thumbKey = `${activeProduct.slug}:${thumbSrc}`;
                    if (!thumbSrc || failedThumbKeys[thumbKey]) {
                      return (
                        <div className="flex flex-col items-center justify-center gap-1 text-center opacity-60">
                          <ImageOff size={16} />
                          <span className="text-[10px] font-medium">No Image</span>
                        </div>
                      );
                    }
                    return (
                      <Image
                        key={thumbKey}
                        src={thumbSrc}
                        unoptimized={/^https?:\/\//i.test(thumbSrc)}
                        alt={`${activeProduct.brand} ${activeProduct.name} thumbnail`}
                        width={160}
                        height={160}
                        sizes="80px"
                        quality={82}
                        loading={isNearView ? "eager" : "lazy"}
                        onError={() =>
                          setFailedThumbKeys((prev) => ({
                            ...prev,
                            [thumbKey]: true,
                          }))
                        }
                        className="max-h-full max-w-full w-auto h-auto object-contain"
                        style={
                          (() => {
                            const match = liveProducts.find((lp) => lp.slug === activeProduct.slug);
                            const tf = match?.devImageTransform;
                            if (!tf) return undefined;
                            return {
                              transform: `${tf.rotateDeg ? `rotate(${tf.rotateDeg}deg) ` : ""}scale(${tf.scale ?? 1})`,
                            };
                          })()
                        }
                      />
                    );
                  })()}
                </div>
                <div className="min-w-0">
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-[0.08em] block ${isDark ? "text-[var(--brand-dark-text-subtle)]" : "text-[var(--brand-ink-muted)]"
                      }`}
                  >
                    {activeProduct.brand}
                  </span>
                  <h3
                    className={`card-title mt-0.5 line-clamp-2 ${isDark ? "text-white" : "text-[var(--brand-ink)]"
                      }`}
                  >
                    {activeProduct.name}
                  </h3>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span
                      className={`text-base sm:text-lg font-bold tabular-nums ${isDark ? "text-white" : "text-[var(--brand-ink)]"
                        }`}
                    >
                      {formatINR(activeProduct.price)}
                    </span>
                    {activeProduct.compareAtPrice && (
                      <span
                        className={`text-xs line-through tabular-nums ${isDark ? "text-[var(--brand-dark-text-subtle)]" : "text-[var(--brand-ink-muted)]"
                          }`}
                      >
                        {formatINR(activeProduct.compareAtPrice)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Core Racket / Gear Specifications */}
              <div
                className={`grid grid-cols-2 gap-x-3.5 gap-y-2 rounded-2xl border p-3.5 ${isDark
                  ? "border-white/10 bg-[#1B1F24]/70"
                  : "border-black/10 bg-[#F8F9FB]"
                  }`}
              >
                <div className="min-w-0">
                  <span
                    className={`text-[11px] font-medium block ${isDark ? "text-[var(--brand-dark-text-subtle)]" : "text-[var(--brand-ink-muted)]"
                      }`}
                  >
                    {categoryId === "rackets" ? "Weight" : "Spec"}
                  </span>
                  <span
                    className={`text-[13px] font-medium mt-0.5 truncate block ${isDark ? "text-white" : "text-[var(--brand-ink)]"
                      }`}
                  >
                    {activeProduct.specs.weight}
                  </span>
                </div>
                <div className="min-w-0">
                  <span
                    className={`text-[11px] font-medium block ${isDark ? "text-[var(--brand-dark-text-subtle)]" : "text-[var(--brand-ink-muted)]"
                      }`}
                  >
                    {categoryId === "rackets" ? "Balance" : "Profile"}
                  </span>
                  <span
                    className={`text-[13px] font-medium mt-0.5 truncate block ${isDark ? "text-white" : "text-[var(--brand-ink)]"
                      }`}
                  >
                    {activeProduct.specs.balance}
                  </span>
                </div>
                <div className="min-w-0">
                  <span
                    className={`text-[11px] font-medium block ${isDark ? "text-[var(--brand-dark-text-subtle)]" : "text-[var(--brand-ink-muted)]"
                      }`}
                  >
                    {categoryId === "rackets" ? "Flex" : "Construction"}
                  </span>
                  <span
                    className={`text-[13px] font-medium mt-0.5 truncate block ${isDark ? "text-white" : "text-[var(--brand-ink)]"
                      }`}
                  >
                    {activeProduct.specs.flex}
                  </span>
                </div>
                <div className="min-w-0">
                  <span
                    className={`text-[11px] font-medium block ${isDark ? "text-[var(--brand-dark-text-subtle)]" : "text-[var(--brand-ink-muted)]"
                      }`}
                  >
                    Player Level
                  </span>
                  <span
                    className={`text-[13px] font-medium mt-0.5 truncate block ${isDark ? "text-white" : "text-[var(--brand-ink)]"
                      }`}
                  >
                    {activeProduct.specs.level}
                  </span>
                </div>
              </div>

              {/* Desktop Inline Option Pickers */}
              <div className="hidden lg:flex flex-col gap-2.5">
                {activeProduct.colours.length > 0 && (
                  <div>
                    <span
                      className={`text-[11px] font-medium block mb-1.5 ${isDark ? "text-[var(--brand-dark-text-subtle)]" : "text-[var(--brand-ink-muted)]"
                        }`}
                    >
                      Colour ·{" "}
                      {(activeProduct.colours[activeColourIdx] ?? activeProduct.colours[0])?.name}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {activeProduct.colours.map((c, idx) => {
                        const selected = idx === activeColourIdx;
                        return (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() => {
                              clearAddFeedback();
                              setColourBySlug((prev) => ({
                                ...prev,
                                [activeProduct.slug]: idx,
                              }));
                            }}
                            className={`px-2.5 py-1 rounded-full border text-xs inline-flex items-center gap-1.5 transition-colors ${selected
                              ? isDark
                                ? "border-white bg-white text-[#111C28] font-medium"
                                : "border-black bg-black text-white font-medium"
                              : isDark
                                ? "border-white/20 text-white/80 hover:border-white/50"
                                : "border-black/25 text-black/80 hover:border-black"
                              }`}
                          >
                            <span
                              className={`w-2.5 h-2.5 rounded-full border ${isDark ? "border-white/30" : "border-black/25"
                                }`}
                              style={{ backgroundColor: c.hex }}
                            />
                            <span>{c.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeProduct.sizes.length > 0 && (
                  <div>
                    <span
                      className={`text-[11px] font-medium block mb-1.5 ${isDark ? "text-[var(--brand-dark-text-subtle)]" : "text-[var(--brand-ink-muted)]"
                        }`}
                    >
                      {categoryId === "rackets"
                        ? "Weight / Grip Size"
                        : categoryId === "footwear"
                          ? "Shoe Size (UK)"
                          : "Available Variant"}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {activeProduct.sizes.map((s) => {
                        const selected = s.label === activeSizeObj?.label;
                        return (
                          <button
                            key={s.label}
                            type="button"
                            disabled={!s.inStock}
                            onClick={() => {
                              clearAddFeedback();
                              setSizeBySlug((prev) => ({
                                ...prev,
                                [activeProduct.slug]: s.label,
                              }));
                            }}
                            className={`px-3 py-1 rounded-full border text-xs tabular-nums transition-colors ${!s.inStock
                              ? isDark
                                ? "border-white/10 text-white/30 line-through cursor-not-allowed"
                                : "border-black/15 text-black/30 line-through cursor-not-allowed"
                              : selected
                                ? isDark
                                  ? "border-white bg-white text-[var(--brand-ink)] font-semibold"
                                  : "border-[var(--brand-ink-strong)] bg-[var(--brand-ink-strong)] text-white font-semibold"
                                : isDark
                                  ? "border-white/25 text-white/85 hover:border-white"
                                  : "border-black/25 text-[var(--brand-ink)] hover:border-black"
                              }`}
                          >
                            {s.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile Bottom-Sheet Option Trigger */}
              <div className="lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(true)}
                  className={`w-full min-h-[44px] py-2.5 px-4 rounded-2xl border flex items-center justify-between text-xs font-medium ${isDark
                    ? "border-white/20 bg-white/[0.04] text-white"
                    : "border-black/25 bg-[#F8F9FB] text-[var(--brand-ink)]"
                    }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal size={14} />
                    <span>
                      {(activeProduct.colours[activeColourIdx] ?? activeProduct.colours[0])?.name} ·{" "}
                      {activeSizeObj?.label}
                    </span>
                  </span>
                  <span className={isDark ? "text-[var(--brand-dark-text-subtle)]" : "text-[var(--brand-ink-muted)]"}>
                    Change
                  </span>
                </button>
              </div>

              {detailError && (
                <p className="text-xs font-medium text-red-400">{detailError}</p>
              )}
            </div>

            {/* CTAs: View Details, 3D Inspect & Add to Bag */}
            <div
              className={`pt-4 mt-4 lg:mt-auto border-t flex flex-col gap-2.5 shrink-0 ${isDark ? "border-white/10" : "border-black/10"
                }`}
            >
              <button
                type="button"
                disabled={!isActiveAvailable || detailAddStatus === "adding"}
                onClick={handleDetailAddToCart}
                className={`w-full h-11 lg:h-10 px-5 rounded-full text-xs font-semibold uppercase tracking-[0.06em] disabled:opacity-45 disabled:cursor-not-allowed transition-all inline-flex items-center justify-center gap-2 ${isDark
                  ? "bg-white text-[var(--brand-ink)] hover:bg-[#EDF2F7]"
                  : "bg-[var(--brand-ink-strong)] text-white hover:bg-[var(--brand-ink-hover)]"
                  }`}
              >
                {detailAddStatus === "adding" ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Adding...</span>
                  </>
                ) : detailAddStatus === "success" ? (
                  <>
                    <Check size={15} />
                    <span>Added to Bag</span>
                  </>
                ) : isActiveShowcaseOnly ? (
                  <span>In-Store Only</span>
                ) : isActiveDraftPreview ? (
                  <span>Preview Only</span>
                ) : (
                  <>
                    <ShoppingBag size={14} />
                    <span>Add to Bag</span>
                  </>
                )}
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <TransitionLink
                  href={`/products/${activeProduct.slug}`}
                  className={`h-11 lg:h-10 px-3 rounded-full border transition-colors text-xs font-semibold uppercase tracking-[0.05em] whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${isDark
                    ? "border-white/20 bg-transparent text-white hover:bg-white/10"
                    : "border-black/20 bg-white text-[var(--brand-ink-strong)] hover:bg-[#F3F4F6]"
                    }`}
                >
                  <span>View Details</span>
                  <ArrowUpRight size={14} className="shrink-0" />
                </TransitionLink>

                <button
                  type="button"
                  onClick={() => openSpotlightFor(activeIndex)}
                  className={`h-11 lg:h-10 px-3 rounded-full border transition-colors text-xs font-semibold uppercase tracking-[0.05em] whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${isDark
                    ? "border-white/20 bg-transparent text-white/90 hover:bg-white/10 hover:text-white"
                    : "border-black/20 bg-white text-[var(--brand-ink)] hover:bg-[#F3F4F6]"
                    }`}
                >
                  <Eye size={14} className="shrink-0" />
                  <span>3D View</span>
                </button>
              </div>

              <button
                type="button"
                aria-pressed={isCompared(activeProduct.slug)}
                onClick={() => toggleCompare(activeProduct.slug)}
                className={`w-full h-9 px-3 rounded-full border transition-colors text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  isCompared(activeProduct.slug)
                    ? isDark
                      ? "border-white bg-white/15 text-white"
                      : "border-[#162332] bg-[#162332] text-white"
                    : isDark
                    ? "border-white/15 bg-transparent text-white/80 hover:border-white/40 hover:text-white"
                    : "border-black/15 bg-transparent text-[var(--brand-ink-muted)] hover:border-black hover:text-[var(--brand-ink)]"
                }`}
              >
                <GitCompareArrows size={13} className="shrink-0" />
                <span>
                  {isCompared(activeProduct.slug)
                    ? "Added to compare"
                    : "Compare product"}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Bottom Sheet Variant Picker */}
      <AnimatePresence>
        {mobileSheetOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Select product variants"
            className="fixed inset-0 z-[92] lg:hidden flex items-end"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.72 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileSheetOpen(false)}
              className="fixed inset-0 bg-black"
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{
                duration: reducedMotion ? 0.05 : 0.35,
                ease: MOTION.easeMotion,
              }}
              className="relative z-10 w-full rounded-t-[28px] bg-[#1E232A] text-white border-t border-white/15 p-6 flex flex-col gap-5 max-h-[80vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-white/15 pb-3">
                <span className="type-label text-white">Select Options</span>
                <button
                  ref={mobileSheetCloseRef}
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="Close options"
                  className="p-2 text-white/75"
                >
                  <X size={18} />
                </button>
              </div>

              {activeProduct.colours.length > 0 && (
                <div>
                  <span className="type-label text-white/60 block mb-2.5">
                    Colour
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {activeProduct.colours.map((c, idx) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() =>
                          setColourBySlug((prev) => ({
                            ...prev,
                            [activeProduct.slug]: idx,
                          }))
                        }
                        className={`px-3.5 py-2 rounded-full border text-xs inline-flex items-center gap-2 ${idx === activeColourIdx
                          ? "border-white bg-white text-black font-semibold"
                          : "border-white/25 text-white/80"
                          }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-white/30"
                          style={{ backgroundColor: c.hex }}
                        />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeProduct.sizes.length > 0 && (
                <div>
                  <span className="type-label text-white/60 block mb-2.5">
                    {categoryId === "rackets"
                      ? "Weight / Grip Size"
                      : categoryId === "footwear"
                        ? "Shoe Size (UK)"
                        : "Variant"}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {activeProduct.sizes.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        disabled={!s.inStock}
                        onClick={() => {
                          setDetailError("");
                          setSizeBySlug((prev) => ({
                            ...prev,
                            [activeProduct.slug]: s.label,
                          }));
                        }}
                        className={`px-4 py-2 rounded-full border font-mono text-xs ${!s.inStock
                          ? "border-white/10 text-white/30 line-through"
                          : s.label === activeSizeObj?.label
                            ? "border-white bg-white text-black font-semibold"
                            : "border-white/25 text-white/85"
                          }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="w-full py-3.5 rounded-full bg-white text-black font-mono text-xs uppercase tracking-[0.14em] font-semibold"
              >
                Done
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* "View Product" FLIP Popup with Interactive Hotspots */}
      <ProductSpotlightModal
        item={spotlightItem}
        sourceRect={spotlightSourceRect}
        initialColourIdx={
          spotlightItem ? colourBySlug[spotlightItem.product.slug] ?? 0 : 0
        }
        initialSize={
          spotlightItem
            ? sizeBySlug[spotlightItem.product.slug] ??
            getDefaultSize(spotlightItem.product)
            : ""
        }
        onClose={() => setSpotlightSlug(null)}
        onColourChange={(idx) => {
          if (!spotlightItem) return;
          setColourBySlug((prev) => ({
            ...prev,
            [spotlightItem.product.slug]: idx,
          }));
        }}
        onSizeChange={(sz) => {
          if (!spotlightItem) return;
          setSizeBySlug((prev) => ({
            ...prev,
            [spotlightItem.product.slug]: sz,
          }));
        }}
        onAddSuccess={showToast}
        onOpenKit={() => setKitDialogOpen(true)}
      />

      {/* "Your Court Kit" Bag Dialog */}
      <CourtKitDialog
        open={kitDialogOpen}
        onClose={() => setKitDialogOpen(false)}
        onNotify={showToast}
      />

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: reducedMotion ? 0.05 : 0.25 }}
            role="status"
            aria-live="polite"
            className="fixed bottom-6 right-6 z-[98] max-w-sm rounded-full bg-white text-black border border-black/15 px-5 py-3 shadow-2xl flex items-center gap-3"
          >
            <span className="text-xs font-medium">{toastMessage}</span>
            <button
              type="button"
              onClick={() => {
                setToastMessage(null);
                setKitDialogOpen(true);
              }}
              className="font-mono text-[10px] uppercase tracking-[0.12em] underline underline-offset-4 shrink-0"
            >
              View Kit
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
