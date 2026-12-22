"use client";

import Image from "next/image";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Draggable } from "gsap/Draggable";
import { Flip } from "gsap/Flip";
import { InertiaPlugin } from "gsap/InertiaPlugin";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, Draggable, Flip, InertiaPlugin);
}
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  RotateCw,
  Ruler,
  X,
} from "lucide-react";
import { MOTION } from "@/config/site";
import { Product, formatINR } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { VantaBackdrop } from "@/components/VantaBackdrop";
import { Magnet } from "@/components/reactbits/Magnet";
import { DecryptedText } from "@/components/reactbits/DecryptedText";

export interface RailFilterChip {
  label: string;
  value: string;
}

interface HangingRailProps {
  id: string;
  baseTheme: "light" | "dark";
  watermarkWord: string;
  eyebrow: string;
  products: Product[];
  filterChips?: RailFilterChip[];
  filterPredicate?: (product: Product, activeFilter: string) => boolean;
  aspectClass: string;
  cardWidthClass: string;
  instructionLabel?: string;
  showSizeGuide?: boolean;
}

function HangerSvg({ isDark }: { isDark: boolean }) {
  const stroke = isDark ? "#ffffff" : "#000000";
  return (
    <svg
      viewBox="0 0 96 54"
      className="w-[74px] h-[42px] block mx-auto pointer-events-none select-none -mt-[6px]"
      fill="none"
      aria-hidden="true"
    >
      {/* Top machined hook seated flush on the 22% rail bar */}
      <path
        d="M48 2 C54.5 2, 58.5 6.8, 55.5 11.5 C53 15.5, 48 16, 48 21 L48 28"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Sculpted hanger shoulders + collar clamp */}
      <path
        d="M48 28 L12 46 L84 46 Z"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="48" cy="28" r="2.5" fill={stroke} />
      <line x1="48" y1="46" x2="48" y2="54" stroke={stroke} strokeWidth="1.5" />
    </svg>
  );
}

export function HangingRail({
  id,
  baseTheme,
  watermarkWord,
  eyebrow,
  products,
  filterChips,
  filterPredicate,
  aspectClass,
  cardWidthClass,
  instructionLabel = "DRAG TO EXPLORE — HOVER TO TURN — CLICK TO DISCOVER",
  showSizeGuide = false,
}: HangingRailProps) {
  const { reducedMotion, lowPerf, addToBag, refreshThemeTriggers } =
    useMotionContext();

  const sectionRef = useRef<HTMLElement | null>(null);
  const bgFlipRef = useRef<HTMLDivElement | null>(null);
  const railLineRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const draggableRef = useRef<Draggable[] | null>(null);
  const savedTrackXRef = useRef<number>(0);
  const isDraggingRef = useRef<boolean>(false);
  const pointerDownPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const flipStateRef = useRef<Flip.FlipState | null>(null);
  const lastClickPointRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const idleTweensRef = useRef<gsap.core.Tween[]>([]);
  const wheelSettleTimerRef = useRef<number | null>(null);

  const [activeFilter, setActiveFilter] = useState<string>(
    filterChips?.[0]?.value ?? "all"
  );
  const [focusedSlug, setFocusedSlug] = useState<string | null>(null);
  const focusedSlugRef = useRef<string | null>(null);
  useEffect(() => {
    focusedSlugRef.current = focusedSlug;
  }, [focusedSlug]);
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const [activeTheme, setActiveTheme] = useState<"light" | "dark">(baseTheme);
  const [flippedSlugs, setFlippedSlugs] = useState<Record<string, boolean>>({});
  const [colourIndexBySlug, setColourIndexBySlug] = useState<
    Record<string, number>
  >({});
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(1);
  const [addedFeedback, setAddedFeedback] = useState<boolean>(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState<boolean>(false);
  const [loadedViews, setLoadedViews] = useState<Record<string, boolean>>({});

  const visibleProducts = useMemo(() => {
    if (!filterPredicate || activeFilter === "all") return products;
    return products.filter((p) => filterPredicate(p, activeFilter));
  }, [products, filterPredicate, activeFilter]);

  const focusedProduct = useMemo(
    () => visibleProducts.find((p) => p.slug === focusedSlug) ?? null,
    [visibleProducts, focusedSlug]
  );

  const hoveredProduct = useMemo(
    () => visibleProducts.find((p) => p.slug === hoveredSlug) ?? null,
    [visibleProducts, hoveredSlug]
  );

  const isDark = activeTheme === "dark";

  // Preload both front and back views before first hover
  useEffect(() => {
    let mounted = true;
    const urls = new Set<string>();
    products.forEach((p) => {
      if (p.front) urls.add(p.front);
      if (p.back) urls.add(p.back);
      p.colours.forEach((c) => {
        if (c.front) urls.add(c.front);
        if (c.back) urls.add(c.back);
      });
    });

    urls.forEach((src) => {
      const img = new window.Image();
      img.onload = () => {
        if (mounted) {
          setLoadedViews((prev) => (prev[src] ? prev : { ...prev, [src]: true }));
        }
      };
      img.onerror = () => {
        if (mounted) {
          setLoadedViews((prev) => (prev[src] ? prev : { ...prev, [src]: false }));
        }
      };
      img.src = src;
    });

    return () => {
      mounted = false;
    };
  }, [products]);

  const getBounds = useCallback(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return { minX: 0, maxX: 0 };
    const overflow = Math.max(0, track.scrollWidth - viewport.clientWidth);
    return { minX: -overflow, maxX: 0 };
  }, []);

  const settleSway = useCallback(
    (immediate = false) => {
      const track = trackRef.current;
      if (!track) return;
      const dragNodes = track.querySelectorAll<HTMLElement>("[data-sway-drag]");
      gsap.to(dragNodes, {
        rotation: 0,
        duration:
          immediate || reducedMotion ? 0.05 : MOTION.durations.railSwayReturn,
        ease: MOTION.gsap.swayReturn,
        overwrite: "auto",
      });
    },
    [reducedMotion]
  );

  const applyVelocitySway = useCallback(
    (velocityX: number) => {
      if (reducedMotion || focusedSlug) return;
      const track = trackRef.current;
      if (!track) return;
      const deg = Math.max(
        -MOTION.sway.railDragClampDeg,
        Math.min(
          MOTION.sway.railDragClampDeg,
          velocityX * MOTION.sway.railDragMultiplier
        )
      );
      const dragNodes = track.querySelectorAll<HTMLElement>("[data-sway-drag]");
      gsap.set(dragNodes, { rotation: deg });
    },
    [focusedSlug, reducedMotion]
  );

  // Initialize Draggable + Intro
  useEffect(() => {
    const section = sectionRef.current;
    const track = trackRef.current;
    const railLine = railLineRef.current;
    if (!section || !track) return;

    const ctx = gsap.context(() => {
      if (!reducedMotion) {
        if (railLine) {
          gsap.fromTo(
            railLine,
            { scaleX: 0 },
            {
              scaleX: 1,
              duration: MOTION.durations.railIntroDraw,
              ease: MOTION.gsap.easeOut,
              scrollTrigger: {
                trigger: section,
                start: "top 78%",
                once: true,
              },
            }
          );
        }

        const dropItems = track.querySelectorAll<HTMLElement>("[data-rail-drop]");
        gsap.fromTo(
          dropItems,
          { y: MOTION.distances.railDropY },
          {
            y: 0,
            duration: MOTION.durations.railIntroDraw,
            stagger: MOTION.staggers.railItem,
            ease: MOTION.gsap.railDrop,
            scrollTrigger: {
              trigger: section,
              start: "top 75%",
              once: true,
            },
          }
        );
      }

      const bounds = getBounds();
      draggableRef.current = Draggable.create(track, {
        type: "x",
        inertia: true,
        bounds,
        edgeResistance: 0.65,
        dragClickables: true,
        minimumMovement: 6,
        onPress() {
          isDraggingRef.current = false;
        },
        onDragStart() {
          isDraggingRef.current = true;
        },
        onDrag() {
          const vx = InertiaPlugin.getVelocity(track, "x") || 0;
          applyVelocitySway(vx);
        },
        onThrowUpdate() {
          const vx = InertiaPlugin.getVelocity(track, "x") || 0;
          applyVelocitySway(vx);
        },
        onDragEnd() {
          if (!this.isThrowing) {
            settleSway();
          }
          window.setTimeout(() => {
            isDraggingRef.current = false;
          }, 40);
        },
        onThrowComplete() {
          settleSway();
          isDraggingRef.current = false;
        },
      });

      ScrollTrigger.refresh();
    }, section);

    const onResize = () => {
      if (draggableRef.current?.[0]) {
        draggableRef.current[0].applyBounds(getBounds());
      }
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      draggableRef.current?.forEach((d) => d.kill());
      draggableRef.current = null;
      ctx.revert();
    };
  }, [applyVelocitySway, getBounds, reducedMotion, settleSway]);

  // Idle sway (+/- 1.2deg, 5s sine, phase offset per visible item), paused when off-screen or lowPerf
  useEffect(() => {
    const section = sectionRef.current;
    const track = trackRef.current;
    idleTweensRef.current.forEach((t) => t.kill());
    idleTweensRef.current = [];
    if (!section || !track || reducedMotion || lowPerf) return;

    const idleNodes = track.querySelectorAll<HTMLElement>("[data-sway-idle]");
    idleNodes.forEach((node, idx) => {
      const phaseOffset = (idx * 0.85) % MOTION.sway.railIdlePeriodSec;
      const tween = gsap.fromTo(
        node,
        { rotation: -MOTION.sway.railIdleDeg },
        {
          rotation: MOTION.sway.railIdleDeg,
          duration: MOTION.sway.railIdlePeriodSec / 2,
          ease: "sine.inOut",
          repeat: -1,
          yoyo: true,
          paused: true,
        }
      );
      tween.seek(phaseOffset);
      idleTweensRef.current.push(tween);
    });

    const io = new IntersectionObserver(
      (entries) => {
        const visible = Boolean(entries[0]?.isIntersecting);
        idleTweensRef.current.forEach((t) => {
          if (visible && !focusedSlugRef.current) t.resume();
          else t.pause();
        });
      },
      { rootMargin: "150px 0px" }
    );
    io.observe(section);

    return () => {
      io.disconnect();
      idleTweensRef.current.forEach((t) => t.kill());
      idleTweensRef.current = [];
    };
  }, [activeFilter, lowPerf, reducedMotion]);

  useEffect(() => {
    refreshThemeTriggers();
  }, [activeTheme, refreshThemeTriggers]);

  // GSAP Flip layout transition when filter chips change
  useLayoutEffect(() => {
    if (!flipStateRef.current || !trackRef.current) return;
    const state = flipStateRef.current;
    flipStateRef.current = null;

    const track = trackRef.current;
    gsap.set(track, { x: 0 });
    savedTrackXRef.current = 0;

    if (!reducedMotion) {
      Flip.from(state, {
        duration: MOTION.durations.railFilterFlip,
        ease: MOTION.gsap.easeInOut,
        stagger: 0.04,
        prune: true,
        onComplete: () => {
          if (draggableRef.current?.[0]) {
            draggableRef.current[0].applyBounds(getBounds());
            draggableRef.current[0].update();
          }
        },
      });
    } else if (draggableRef.current?.[0]) {
      draggableRef.current[0].applyBounds(getBounds());
      draggableRef.current[0].update();
    }
  }, [activeFilter, getBounds, reducedMotion]);

  const handleFilterClick = (nextValue: string) => {
    if (nextValue === activeFilter || focusedSlug) return;
    if (trackRef.current) {
      const targets = trackRef.current.querySelectorAll("[data-rail-item]");
      flipStateRef.current = Flip.getState(targets);
    }
    setActiveFilter(nextValue);
  };

  const animateCardFlip = useCallback(
    (slug: string, toBack: boolean) => {
      const track = trackRef.current;
      if (!track) return;
      const cardEl = track.querySelector<HTMLElement>(
        `[data-flip-card="${slug}"]`
      );
      if (!cardEl) return;
      gsap.to(cardEl, {
        rotateY: toBack ? 180 : 0,
        duration: reducedMotion ? 0.05 : MOTION.durations.railFlip,
        ease: MOTION.gsap.easeInOut,
        overwrite: "auto",
      });
    },
    [reducedMotion]
  );

  const toggleCardFlip = (slug: string) => {
    setFlippedSlugs((prev) => {
      const nextVal = !prev[slug];
      animateCardFlip(slug, nextVal);
      return { ...prev, [slug]: nextVal };
    });
  };

  // Restore from Focus Mode back to exact rail position
  const closeFocus = useCallback(() => {
    if (!focusedSlug) return;
    const section = sectionRef.current;
    const track = trackRef.current;
    const bgFlip = bgFlipRef.current;

    setFocusedSlug(null);
    setSizeGuideOpen(false);
    setAddedFeedback(false);
    setActiveTheme(baseTheme);

    if (bgFlip && section) {
      const { x, y } = lastClickPointRef.current;
      if (reducedMotion) {
        gsap.set(bgFlip, {
          clipPath: `circle(0px at ${x}px ${y}px)`,
          clearProps: "backgroundColor",
        });
      } else {
        gsap.to(bgFlip, {
          clipPath: `circle(0px at ${x}px ${y}px)`,
          duration: MOTION.durations.railBgFlip * 0.75,
          ease: MOTION.gsap.easeInOut,
          onComplete: () => {
            gsap.set(bgFlip, { clearProps: "backgroundColor" });
          },
        });
      }
    }

    if (track) {
      const itemNodes = track.querySelectorAll<HTMLElement>("[data-rail-item]");
      gsap.to(itemNodes, {
        x: 0,
        scale: 1,
        filter: "blur(0px)",
        duration: reducedMotion ? 0.05 : MOTION.durations.railFocusSlide * 0.85,
        ease: MOTION.gsap.easeOut,
        clearProps: "zIndex,filter",
      });
      gsap.to(track, {
        x: savedTrackXRef.current,
        duration: reducedMotion ? 0.05 : MOTION.durations.railFocusSlide * 0.85,
        ease: MOTION.gsap.easeOut,
        onComplete: () => {
          if (draggableRef.current?.[0]) {
            draggableRef.current[0].enable();
            draggableRef.current[0].update();
          }
          idleTweensRef.current.forEach((t) => t.resume());
        },
      });
    }
  }, [baseTheme, focusedSlug, reducedMotion]);

  // Enter Focus Mode on Click or Keyboard Activate
  const openFocus = (
    product: Product,
    index: number,
    e: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>
  ) => {
    if ("clientX" in e) {
      if (isDraggingRef.current) return;
      const dx = Math.abs(e.clientX - pointerDownPosRef.current.x);
      const dy = Math.abs(e.clientY - pointerDownPosRef.current.y);
      if (dx > 6 || dy > 6) return;
    }

    if (focusedSlug === product.slug) return;

    const section = sectionRef.current;
    const track = trackRef.current;
    const bgFlip = bgFlipRef.current;
    if (!section || !track) return;

    savedTrackXRef.current = Number(gsap.getProperty(track, "x")) || 0;
    draggableRef.current?.[0]?.disable();
    idleTweensRef.current.forEach((t) => t.pause());

    const swayNodes = track.querySelectorAll<HTMLElement>(
      "[data-sway-drag], [data-sway-idle]"
    );
    gsap.to(swayNodes, {
      rotation: 0,
      duration: 0.35,
      ease: MOTION.gsap.easeOut,
    });

    const secRect = section.getBoundingClientRect();
    let clickX = secRect.width * 0.4;
    let clickY = secRect.height * 0.5;
    if ("clientX" in e) {
      clickX = e.clientX - secRect.left;
      clickY = e.clientY - secRect.top;
    } else {
      const targetRect = e.currentTarget.getBoundingClientRect();
      clickX = targetRect.left + targetRect.width / 2 - secRect.left;
      clickY = targetRect.top + targetRect.height / 2 - secRect.top;
    }
    lastClickPointRef.current = { x: clickX, y: clickY };

    const maxR = Math.hypot(
      Math.max(clickX, secRect.width - clickX),
      Math.max(clickY, secRect.height - clickY)
    );

    const targetTheme: "light" | "dark" =
      product.theme === "light" ? "dark" : "light";

    if (bgFlip && targetTheme !== baseTheme) {
      bgFlip.style.backgroundColor =
        targetTheme === "dark" ? "#000000" : "#ffffff";
      if (reducedMotion) {
        gsap.set(bgFlip, {
          clipPath: `circle(${Math.ceil(maxR)}px at ${clickX}px ${clickY}px)`,
        });
      } else {
        gsap.fromTo(
          bgFlip,
          { clipPath: `circle(0px at ${clickX}px ${clickY}px)` },
          {
            clipPath: `circle(${Math.ceil(maxR)}px at ${clickX}px ${clickY}px)`,
            duration: MOTION.durations.railBgFlip,
            ease: MOTION.gsap.easeOut,
          }
        );
      }
    }

    setActiveTheme(targetTheme);
    setFocusedSlug(product.slug);
    setFlippedSlugs((prev) => ({ ...prev, [product.slug]: false }));
    animateCardFlip(product.slug, false);

    const firstInStock = product.sizes.find((s) => s.inStock) ?? product.sizes[0];
    setSelectedSize(firstInStock?.label ?? "Standard");
    setQuantity(1);
    setAddedFeedback(false);
    setSizeGuideOpen(false);

    const itemNodes = Array.from(
      track.querySelectorAll<HTMLElement>("[data-rail-item]")
    );
    const selectedNode = itemNodes[index];
    if (selectedNode) {
      const vw = window.innerWidth;
      const panelWidth = vw >= 1280 ? 480 : vw >= 1024 ? 420 : 0;
      const itemRect = selectedNode.getBoundingClientRect();
      const itemCenterX = itemRect.left + itemRect.width / 2;
      const targetCenterX = (vw - panelWidth) * 0.5;
      const deltaX = targetCenterX - itemCenterX;
      const leftSpread = Math.round(
        vw * (MOTION.distances.railNeighbourOffsetVw / 100)
      );
      const rightSpread = Math.round(
        vw * (MOTION.distances.railNeighbourOffsetVw / 100) + panelWidth * 0.55
      );

      itemNodes.forEach((node, idx) => {
        if (idx === index) {
          gsap.set(node, { zIndex: 45 });
          gsap.to(node, {
            x: deltaX,
            scale: MOTION.distances.railFocusScale,
            filter: "none",
            duration: reducedMotion ? 0.05 : MOTION.durations.railFocusSlide,
            ease: MOTION.gsap.easeOut,
          });
        } else {
          const offsetX =
            idx < index ? deltaX - leftSpread : deltaX + rightSpread;
          gsap.set(node, { zIndex: 10 });
          gsap.to(node, {
            x: offsetX,
            scale: MOTION.distances.railNeighbourScale,
            filter:
              reducedMotion || lowPerf
                ? "none"
                : `blur(${MOTION.distances.railNeighbourBlurPx}px)`,
            duration: reducedMotion ? 0.05 : MOTION.durations.railFocusSlide,
            ease: MOTION.gsap.easeOut,
          });
        }
      });
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && focusedSlug) {
        closeFocus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeFocus, focusedSlug]);

  const nudgeTrack = useCallback(
    (delta: number) => {
      if (focusedSlug || !trackRef.current) return;
      const track = trackRef.current;
      const { minX, maxX } = getBounds();
      const currentX = Number(gsap.getProperty(track, "x")) || 0;
      const nextX = Math.max(minX, Math.min(maxX, currentX + delta));
      gsap.to(track, {
        x: nextX,
        duration: reducedMotion ? 0.05 : 0.45,
        ease: MOTION.gsap.easeOut,
        onUpdate: () => draggableRef.current?.[0]?.update(),
      });
      applyVelocitySway(delta * 4);
      if (wheelSettleTimerRef.current) {
        window.clearTimeout(wheelSettleTimerRef.current);
      }
      wheelSettleTimerRef.current = window.setTimeout(() => settleSway(), 120);
    },
    [applyVelocitySway, focusedSlug, getBounds, reducedMotion, settleSway]
  );

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (focusedSlugRef.current) return;
      const horizontalDelta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY)
          ? e.deltaX
          : e.shiftKey
          ? e.deltaY
          : 0;
      if (Math.abs(horizontalDelta) > 2) {
        e.preventDefault();
        nudgeTrack(-horizontalDelta * 1.15);
      }
    };
    viewport.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onNativeWheel);
  }, [nudgeTrack]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (focusedSlug) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      nudgeTrack(-300);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      nudgeTrack(300);
    }
  };

  const getProductViews = (product: Product) => {
    const idx = colourIndexBySlug[product.slug] ?? 0;
    const colour = product.colours[idx];
    const front = colour?.front ?? product.front;
    const back = colour?.back ?? product.back;
    const hasBack = Boolean(back) && loadedViews[back] !== false;
    return { front, back, hasBack, activeColour: colour?.name ?? "Default" };
  };

  const handleAddFocusedToBag = () => {
    if (!focusedProduct) return;
    const views = getProductViews(focusedProduct);
    addToBag({
      slug: focusedProduct.slug,
      name: focusedProduct.name,
      brand: focusedProduct.brand,
      price: focusedProduct.price,
      image: views.front,
      size: selectedSize || focusedProduct.sizes[0]?.label || "Standard",
      colour: views.activeColour,
      quantity,
    });
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 1800);
  };

  // Dynamic giant backdrop word: active focused series (never clips) or category watermark
  const activeBackdropText = focusedProduct
    ? focusedProduct.series.toUpperCase()
    : watermarkWord;

  const activeSpotlightProduct = focusedProduct ?? hoveredProduct;

  return (
    <section
      id={id}
      ref={sectionRef}
      data-theme={activeTheme}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onClick={(e) => {
        if (!focusedSlug) return;
        const target = e.target as HTMLElement;
        if (
          !target.closest("[data-focus-panel]") &&
          !target.closest(`[data-rail-item="${focusedSlug}"]`)
        ) {
          closeFocus();
        }
      }}
      className={`relative w-full min-h-[840px] lg:h-[min(100vh,960px)] overflow-hidden select-none outline-none border-t ${
        baseTheme === "dark"
          ? "bg-black text-white border-white"
          : "bg-white text-black border-black"
      }`}
      style={{
        color: isDark ? "#ffffff" : "#000000",
      }}
    >
      {/* Monochrome Vanta WebGL Backdrop (Fog on dark, Waves on light) */}
      <VantaBackdrop
        variant={baseTheme === "dark" ? "fog-dark" : "waves-light"}
        opacity={baseTheme === "dark" ? 0.92 : 0.72}
        className="z-0"
      />

      {/* Circular Clip-Path Background Flip Layer (900ms, eclipses base & Vanta) */}
      <div
        ref={bgFlipRef}
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none z-[1]"
        style={{ clipPath: "circle(0px at 50% 50%)" }}
      />

      {/* Architectural Studio Grid & Overhead White Spotlight Cone on Dark Sections */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none z-[1] ${
          isDark ? "studio-grid-dark" : "studio-grid-light"
        }`}
      />
      {isDark && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none z-[1] studio-spotlight-cone"
        />
      )}

      {/* Giant Outlined Backdrop Word (morphs to focused product series, centered in open stage) */}
      <div
        aria-hidden="true"
        className={`absolute left-0 top-[30%] z-[2] flex items-center justify-center pointer-events-none overflow-hidden px-[4vw] ${
          focusedSlug ? "right-0 lg:right-[420px] xl:right-[480px]" : "right-0"
        }`}
      >
        <span
          className="font-bold uppercase leading-[0.86] tracking-[-0.045em] text-center whitespace-nowrap"
          style={{
            fontFamily: "var(--font-inter-tight), Inter Tight, sans-serif",
            fontSize: focusedProduct
              ? "clamp(54px, 10.5vw, 175px)"
              : "clamp(108px, 19vw, 310px)",
            color: "transparent",
            WebkitTextStroke: isDark ? "1px #ffffff" : "1px #000000",
            transition: `all ${MOTION.durations.railBgFlip * 500}ms ${MOTION.easeCss}`,
          }}
        >
          {activeBackdropText}
        </span>
      </div>

      {/* Top Row: Eyebrow + Filter Chips */}
      <div className="relative z-30 site-container pt-10 lg:pt-12 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <DecryptedText text={eyebrow} animateOn="view" className="type-label" />
          <span className="type-label hidden sm:inline">
            · {String(visibleProducts.length).padStart(2, "0")} OBJECTS
          </span>
        </div>

        {filterChips && filterChips.length > 0 && !focusedSlug && (
          <div
            role="group"
            aria-label={`Filter ${watermarkWord.toLowerCase()}`}
            className="flex flex-wrap items-center gap-2"
          >
            {filterChips.map((chip) => {
              const selected = activeFilter === chip.value;
              const chipBg = selected
                ? isDark
                  ? "#ffffff"
                  : "#000000"
                : isDark
                ? "#000000"
                : "#ffffff";
              const chipColor = selected
                ? isDark
                  ? "#000000"
                  : "#ffffff"
                : isDark
                ? "#ffffff"
                : "#000000";
              return (
                <button
                  key={chip.value}
                  type="button"
                  disabled={Boolean(focusedSlug)}
                  onClick={() => handleFilterClick(chip.value)}
                  className="px-5 py-2 rounded-full type-label border"
                  style={{
                    backgroundColor: chipBg,
                    color: chipColor,
                    borderColor: isDark ? "#ffffff" : "#000000",
                    transition: `background-color 250ms ${MOTION.easeCss}, color 250ms ${MOTION.easeCss}`,
                  }}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Studio Horizon Line near Floor (12% from bottom) for depth */}
      <div
        aria-hidden="true"
        className={`absolute left-[4vw] right-[4vw] bottom-[12%] h-[1px] pointer-events-none z-[3] ${
          isDark ? "bg-white" : "bg-black"
        }`}
      />

      {/* Rail Stage anchored strictly at 21% section height so hangers never detach */}
      <div
        ref={viewportRef}
        data-cursor={focusedSlug ? undefined : "drag"}
        className="absolute left-0 right-0 top-[21%] bottom-[76px] z-20"
      >
        {/* Crisp 1px Rail Bar */}
        <div
          ref={railLineRef}
          aria-hidden="true"
          className="absolute top-0 left-0 right-0 pointer-events-none z-10 origin-left"
        >
          <div className={`h-[1.5px] w-full ${isDark ? "bg-white" : "bg-black"}`} />
        </div>

        <div
          ref={trackRef}
          className="absolute top-0 left-0 flex items-start gap-8 lg:gap-12 px-[6vw] will-change-transform z-20"
        >
          {visibleProducts.map((product, index) => {
            const views = getProductViews(product);
            const isFlipped = Boolean(flippedSlugs[product.slug]);
            const isThisFocused = focusedSlug === product.slug;
            const isBlurredNeighbour =
              Boolean(focusedSlug) && !isThisFocused;
            const isHovered = hoveredSlug === product.slug;

            return (
              <article
                key={product.slug}
                data-rail-item={product.slug}
                className={`relative shrink-0 ${cardWidthClass} flex flex-col items-center ${
                  isBlurredNeighbour ? "pointer-events-none" : ""
                }`}
              >
                <div data-rail-drop className="w-full">
                  <div
                    data-sway-drag
                    style={{ transformOrigin: "50% 0%" }}
                    className="w-full"
                  >
                    <div
                      data-sway-idle
                      style={{ transformOrigin: "50% 0%" }}
                      className="relative w-full flex flex-col items-center"
                    >
                      {/* Hanger Hook attached straight onto the rail line */}
                      <HangerSvg isDark={isDark} />

                      {/* Pure White Studio Aura behind object on dark theme (or when focused) */}
                      {isDark && (isThisFocused || isHovered) && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-[-20%] top-[4%] bottom-[10%] studio-glow-white pointer-events-none -z-10"
                        />
                      )}

                      {/* Clickable & Keyboard-accessible Museum Object (ZERO bulky card borders) */}
                      <div
                        role="button"
                        tabIndex={focusedSlug ? -1 : 0}
                        aria-label={`Inspect ${product.name}`}
                        data-cursor="view"
                        onPointerDown={(e) => {
                          pointerDownPosRef.current = {
                            x: e.clientX,
                            y: e.clientY,
                          };
                        }}
                        onMouseEnter={() => {
                          setHoveredSlug(product.slug);
                          idleTweensRef.current[index]?.pause();
                          if (
                            !focusedSlug &&
                            views.hasBack &&
                            !window.matchMedia("(pointer: coarse)").matches
                          ) {
                            setFlippedSlugs((prev) => ({
                              ...prev,
                              [product.slug]: true,
                            }));
                            animateCardFlip(product.slug, true);
                          }
                        }}
                        onMouseLeave={() => {
                          setHoveredSlug((prev) =>
                            prev === product.slug ? null : prev
                          );
                          if (!focusedSlug) {
                            idleTweensRef.current[index]?.resume();
                          }
                          if (!focusedSlug && views.hasBack) {
                            setFlippedSlugs((prev) => ({
                              ...prev,
                              [product.slug]: false,
                            }));
                            animateCardFlip(product.slug, false);
                          }
                        }}
                        onClick={(e) => openFocus(product, index, e)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openFocus(product, index, e);
                          }
                        }}
                        className="w-full cursor-pointer text-left outline-none flex flex-col items-center"
                      >
                        <div style={{ perspective: "1200px" }} className="w-full">
                          <div
                            data-flip-card={product.slug}
                            className={`relative w-full ${aspectClass}`}
                            style={{ transformStyle: "preserve-3d" }}
                          >
                            {/* Front Side */}
                            <div
                              className="absolute inset-0 flex items-center justify-center p-1"
                              style={{ backfaceVisibility: "hidden" }}
                            >
                              <div className="relative w-full h-full">
                                <Image
                                  src={views.front}
                                  unoptimized={/^https?:\/\//i.test(views.front)}
                                  alt={`${product.name} front view`}
                                  fill
                                  sizes="(max-width: 768px) 220px, 280px"
                                  loading="eager"
                                  draggable={false}
                                  className={`object-contain pointer-events-none ${
                                    isDark
                                      ? "product-shadow-dark"
                                      : "product-shadow-light"
                                  }`}
                                />
                              </div>
                            </div>

                            {/* Back Side */}
                            {views.hasBack && (
                              <div
                                className="absolute inset-0 flex items-center justify-center p-1"
                                style={{
                                  backfaceVisibility: "hidden",
                                  transform: "rotateY(180deg)",
                                }}
                              >
                                <div className="relative w-full h-full">
                                  <Image
                                    src={views.back}
                                    unoptimized={/^https?:\/\//i.test(views.back)}
                                    alt={`${product.name} back view`}
                                    fill
                                    sizes="(max-width: 768px) 220px, 280px"
                                    loading="eager"
                                    draggable={false}
                                    className={`object-contain pointer-events-none ${
                                      isDark
                                        ? "product-shadow-dark"
                                        : "product-shadow-light"
                                    }`}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Grounded Contact Shadow Ellipse */}
                        <div
                          aria-hidden="true"
                          className={`w-[58%] h-[14px] mt-1 rounded-full pointer-events-none ${
                            isDark ? "floor-shadow-white" : "floor-shadow-black"
                          }`}
                        />

                        {/* Whisper-minimal Museum Index below object (no truncation) */}
                        {!isThisFocused && (
                          <div
                            className="w-full pt-3 flex flex-col items-center text-center gap-1 px-1"
                            style={{ color: isDark ? "#ffffff" : "#000000" }}
                          >
                            <span className="type-label leading-snug">
                              {String(index + 1).padStart(2, "0")} ·{" "}
                              {product.name}
                            </span>
                            <span className="type-label">
                              {formatINR(product.price)}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Discrete Flip Trigger near Hanger Collar for Touch & Keyboard */}
                      {!isThisFocused && views.hasBack && (
                        <button
                          type="button"
                          aria-label={`Flip ${product.name} to ${
                            isFlipped ? "front" : "back"
                          } view`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCardFlip(product.slug);
                          }}
                          className={`absolute right-0 top-[46px] w-8 h-8 rounded-full border flex items-center justify-center z-30 ${
                            isDark
                              ? "bg-black border-white text-white hover:bg-white hover:text-black"
                              : "bg-white border-black text-black hover:bg-black hover:text-white"
                          }`}
                          style={{
                            transition: `background-color 250ms ${MOTION.easeCss}, color 250ms ${MOTION.easeCss}`,
                          }}
                        >
                          <RotateCw size={12} strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Bottom Row: Instruction + Active Spotlight Readout + Magnetic Arrow Nudge */}
      <div className="absolute inset-x-0 bottom-0 z-30 site-container pb-7 flex flex-wrap items-center justify-between gap-4">
        <DecryptedText
          text={instructionLabel}
          animateOn="view"
          className="type-label"
        />

        {activeSpotlightProduct && !focusedSlug && (
          <span className="type-label hidden xl:inline px-4 py-1.5 rounded-full border border-current">
            {activeSpotlightProduct.brand} {activeSpotlightProduct.name} ·{" "}
            {formatINR(activeSpotlightProduct.price)}
          </span>
        )}

        <div className="flex items-center gap-2">
          <Magnet strength={0.3}>
            <button
              type="button"
              aria-label="Scroll rail left"
              disabled={Boolean(focusedSlug)}
              onClick={() => nudgeTrack(360)}
              className="w-10 h-10 rounded-full border flex items-center justify-center"
              style={{
                borderColor: isDark ? "#ffffff" : "#000000",
                color: isDark ? "#ffffff" : "#000000",
                backgroundColor: isDark ? "#000000" : "#ffffff",
              }}
            >
              <ChevronLeft size={16} strokeWidth={1.75} />
            </button>
          </Magnet>
          <Magnet strength={0.3}>
            <button
              type="button"
              aria-label="Scroll rail right"
              disabled={Boolean(focusedSlug)}
              onClick={() => nudgeTrack(-360)}
              className="w-10 h-10 rounded-full border flex items-center justify-center"
              style={{
                borderColor: isDark ? "#ffffff" : "#000000",
                color: isDark ? "#ffffff" : "#000000",
                backgroundColor: isDark ? "#000000" : "#ffffff",
              }}
            >
              <ChevronRight size={16} strokeWidth={1.75} />
            </button>
          </Magnet>
        </div>
      </div>

      {/* Focus Mode Editorial Details Sheet (500ms slide-in from right) */}
      <AnimatePresence>
        {focusedProduct && (
          <motion.aside
            data-focus-panel
            key={focusedProduct.slug}
            aria-label={`${focusedProduct.name} quick details`}
            initial={
              reducedMotion ? { opacity: 0 } : { x: "100%", opacity: 0 }
            }
            animate={reducedMotion ? { opacity: 1 } : { x: "0%", opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { x: "100%", opacity: 0 }}
            transition={{
              duration: reducedMotion ? 0.05 : MOTION.durations.railDetailsPanel,
              ease: MOTION.easeMotion,
            }}
            className={`absolute top-0 right-0 bottom-0 z-50 w-full sm:w-[420px] xl:w-[480px] p-8 lg:p-12 flex flex-col justify-between overflow-y-auto border-l ${
              isDark
                ? "bg-black text-white border-white"
                : "bg-white text-black border-black"
            }`}
          >
            <div className="flex flex-col gap-7 pt-10">
              {/* Top Close & Brand */}
              <div className="flex items-center justify-between border-b border-current pb-4">
                <span className="type-label">
                  {focusedProduct.brand} · {focusedProduct.series}
                </span>
                <button
                  type="button"
                  aria-label="Close product focus"
                  onClick={closeFocus}
                  className={`w-10 h-10 rounded-full border flex items-center justify-center ${
                    isDark
                      ? "border-white text-white hover:bg-white hover:text-black"
                      : "border-black text-black hover:bg-black hover:text-white"
                  }`}
                >
                  <X size={16} strokeWidth={1.75} />
                </button>
              </div>

              {/* Editorial Name & Price */}
              <div>
                <h3
                  className="type-heading leading-[0.98]"
                  style={{ fontSize: "clamp(32px, 3vw, 44px)" }}
                >
                  {focusedProduct.name}
                </h3>
                <div className="flex items-baseline gap-4 mt-4">
                  <span className="font-semibold text-[26px] tracking-[-0.02em]">
                    {formatINR(focusedProduct.price)}
                  </span>
                  {focusedProduct.compareAtPrice && (
                    <span className="type-label line-through">
                      {formatINR(focusedProduct.compareAtPrice)}
                    </span>
                  )}
                </div>
              </div>

              {/* Front / Back Toggle Control */}
              {getProductViews(focusedProduct).hasBack && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFlippedSlugs((p) => ({
                        ...p,
                        [focusedProduct.slug]: false,
                      }));
                      animateCardFlip(focusedProduct.slug, false);
                    }}
                    className={`px-5 py-2 rounded-full type-label border ${
                      !flippedSlugs[focusedProduct.slug]
                        ? isDark
                          ? "bg-white text-black border-white"
                          : "bg-black text-white border-black"
                        : "border-current"
                    }`}
                  >
                    Front View
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFlippedSlugs((p) => ({
                        ...p,
                        [focusedProduct.slug]: true,
                      }));
                      animateCardFlip(focusedProduct.slug, true);
                    }}
                    className={`px-5 py-2 rounded-full type-label border ${
                      flippedSlugs[focusedProduct.slug]
                        ? isDark
                          ? "bg-white text-black border-white"
                          : "bg-black text-white border-black"
                        : "border-current"
                    }`}
                  >
                    Back View
                  </button>
                </div>
              )}

              {/* Colour Switcher */}
              {focusedProduct.colours.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  <span className="type-label">
                    Colour —{" "}
                    {
                      focusedProduct.colours[
                        colourIndexBySlug[focusedProduct.slug] ?? 0
                      ]?.name
                    }
                  </span>
                  <div className="flex items-center gap-3">
                    {focusedProduct.colours.map((colour, cIdx) => {
                      const active =
                        (colourIndexBySlug[focusedProduct.slug] ?? 0) === cIdx;
                      return (
                        <button
                          key={colour.name}
                          type="button"
                          aria-label={`Select colour ${colour.name}`}
                          onClick={() =>
                            setColourIndexBySlug((prev) => ({
                              ...prev,
                              [focusedProduct.slug]: cIdx,
                            }))
                          }
                          className={`w-8 h-8 rounded-full border-2 ${
                            active
                              ? isDark
                                ? "border-white scale-110"
                                : "border-black scale-110"
                              : isDark
                              ? "border-black"
                              : "border-white"
                          }`}
                          style={{
                            outline: isDark
                              ? "1px solid #ffffff"
                              : "1px solid #000000",
                            backgroundColor: colour.hex,
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Size / Spec Selector */}
              {focusedProduct.sizes.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="type-label">
                      {focusedProduct.category === "shoes"
                        ? "Select Size"
                        : "Weight / Grip"}
                    </span>
                    {showSizeGuide && (
                      <button
                        type="button"
                        onClick={() => setSizeGuideOpen((prev) => !prev)}
                        className="type-label inline-flex items-center gap-1.5 link-underline"
                      >
                        <Ruler size={13} strokeWidth={1.75} />
                        <span>Size Guide</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {focusedProduct.sizes.map((sizeObj) => {
                      const isSelected = selectedSize === sizeObj.label;
                      if (!sizeObj.inStock) {
                        return (
                          <div
                            key={sizeObj.label}
                            aria-disabled="true"
                            className="px-3 py-2.5 rounded-full border border-current flex items-center justify-between gap-2"
                          >
                            <span className="type-label line-through">
                              {sizeObj.label}
                            </span>
                            <span className="type-label">Sold out</span>
                          </div>
                        );
                      }

                      return (
                        <button
                          key={sizeObj.label}
                          type="button"
                          onClick={() => setSelectedSize(sizeObj.label)}
                          className={`px-3 py-2.5 rounded-full border type-label ${
                            isSelected
                              ? isDark
                                ? "bg-white text-black border-white"
                                : "bg-black text-white border-black"
                              : "border-current"
                          }`}
                        >
                          {sizeObj.label}
                        </button>
                      );
                    })}
                  </div>

                  {sizeGuideOpen && (
                    <div className="mt-2 p-4 rounded-[18px] border border-current text-[13px] leading-relaxed">
                      <p className="type-label mb-2">UK / CM COURT FIT</p>
                      <p>
                        UK 7 = 25.5cm · UK 8 = 26.5cm · UK 9 = 27.5cm · UK 10 =
                        28.5cm · UK 11 = 29.5cm
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Specs Matrix */}
              <div className="grid grid-cols-2 gap-4 border-t border-b border-current py-4">
                <div>
                  <span className="type-label block mb-1">Weight</span>
                  <span className="text-[15px] font-medium">
                    {focusedProduct.specs.weight}
                  </span>
                </div>
                <div>
                  <span className="type-label block mb-1">Profile</span>
                  <span className="text-[15px] font-medium">
                    {focusedProduct.specs.balance}
                  </span>
                </div>
                <div>
                  <span className="type-label block mb-1">Flex</span>
                  <span className="text-[15px] font-medium">
                    {focusedProduct.specs.flex}
                  </span>
                </div>
                <div>
                  <span className="type-label block mb-1">Level</span>
                  <span className="text-[15px] font-medium">
                    {focusedProduct.specs.level}
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-col gap-3 pt-6">
              <div className="flex items-center gap-3">
                <div className="flex items-center border border-current rounded-full px-3 py-2.5 gap-4">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  >
                    <Minus size={14} strokeWidth={1.75} />
                  </button>
                  <span className="type-label tabular-nums w-4 text-center">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => q + 1)}
                  >
                    <Plus size={14} strokeWidth={1.75} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAddFocusedToBag}
                  className={`flex-1 py-4 px-6 type-label ${
                    isDark ? "btn-solid-white" : "btn-solid-black"
                  }`}
                >
                  {addedFeedback ? "Added to Bag" : "Add to Bag"}
                </button>
              </div>

              <TransitionLink
                href={`/products/${focusedProduct.slug}`}
                className="type-label py-2.5 inline-flex items-center justify-between border-b border-current"
              >
                <span>Full Product Page</span>
                <ArrowRight size={14} strokeWidth={1.75} />
              </TransitionLink>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </section>
  );
}
