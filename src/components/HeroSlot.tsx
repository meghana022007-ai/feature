"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight } from "lucide-react";
import { HERO_CONFIG, assetUrl } from "@/config/site";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

export function HeroSlot() {
  const { reducedMotion, refreshThemeTriggers } = useMotionContext();
  const [heroInView, setHeroInView] = useState(true);
  const [curtainDone, setCurtainDone] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const curtainLeftRef = useRef<HTMLDivElement | null>(null);
  const curtainRightRef = useRef<HTMLDivElement | null>(null);
  const wordingLeftRef = useRef<HTMLSpanElement | null>(null);
  const wordingRightRef = useRef<HTMLSpanElement | null>(null);
  const shuttleScrollRef = useRef<HTMLDivElement | null>(null);
  const shuttleTiltRef = useRef<HTMLDivElement | null>(null);
  const skyParallaxRef = useRef<HTMLDivElement | null>(null);

  // Sync global floating header theme and pause ambient hero animations when offscreen
  useEffect(() => {
    const raf = requestAnimationFrame(() => refreshThemeTriggers());
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === "undefined") {
      return () => cancelAnimationFrame(raf);
    }
    const io = new IntersectionObserver(
      (entries) => {
        setHeroInView(entries.some((e) => e.isIntersecting));
      },
      { rootMargin: "120px 0px" }
    );
    io.observe(section);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [refreshThemeTriggers]);

  // Entrance curtain slide: twin frosted panels part outward to reveal the hero stage
  useEffect(() => {
    if (reducedMotion || curtainDone) return;
    const left = curtainLeftRef.current;
    const right = curtainRightRef.current;
    if (!left || !right) return;

    const tl = gsap.timeline({
      delay: 0.12,
      onComplete: () => setCurtainDone(true),
    });

    tl.to(
      left,
      {
        xPercent: -102,
        duration: 0.95,
        ease: "power3.inOut",
      },
      0
    ).to(
      right,
      {
        xPercent: 102,
        duration: 0.95,
        ease: "power3.inOut",
      },
      0
    );

    return () => {
      tl.kill();
    };
  }, [reducedMotion, curtainDone]);

  // Scrubbed horizontal split: "FEAT" glides left, "HERS" glides right as shuttle lifts
  useEffect(() => {
    if (reducedMotion) return;
    const section = sectionRef.current;
    const wordLeft = wordingLeftRef.current;
    const wordRight = wordingRightRef.current;
    const shuttle = shuttleScrollRef.current;
    if (!section || !wordLeft || !wordRight || !shuttle) return;

    const mm = gsap.matchMedia();

    mm.add(
      {
        desktop: "(min-width: 640px)",
        mobile: "(max-width: 639px)",
      },
      (context) => {
        const isDesktop = context.conditions?.desktop;
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: section,
            start: "top top",
            end: "+=200",
            scrub: 0.35,
            invalidateOnRefresh: true,
          },
        });

        tl.to(
          wordLeft,
          {
            x: isDesktop ? -260 : -110,
            opacity: 0.2,
            ease: "none",
          },
          0
        )
          .to(
            wordRight,
            {
              x: isDesktop ? 260 : 110,
              opacity: 0.2,
              ease: "none",
            },
            0
          )
          .to(
            shuttle,
            {
              y: isDesktop ? -155 : -115,
              ease: "none",
            },
            0
          );
      }
    );

    const raf = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => {
      cancelAnimationFrame(raf);
      mm.revert();
    };
  }, [reducedMotion]);

  // Subtle GPU-composited cursor depth parallax (zero React state re-renders)
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || e.pointerType !== "mouse") return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2; // -1..1
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2; // -1..1

    if (shuttleTiltRef.current) {
      const rx = (-ny * 6.5).toFixed(2);
      const ry = (nx * 9.5).toFixed(2);
      const tx = (nx * 10).toFixed(1);
      const ty = (ny * 7).toFixed(1);
      shuttleTiltRef.current.style.transform = `perspective(1200px) translate3d(${tx}px, ${ty}px, 0) rotateX(${rx}deg) rotateY(${ry}deg)`;
    }
    if (skyParallaxRef.current) {
      const sx = (-nx * 6).toFixed(1);
      const sy = (-ny * 4).toFixed(1);
      skyParallaxRef.current.style.transform = `translate3d(${sx}px, ${sy}px, 0) scale(1.03)`;
    }
  };

  const handlePointerLeave = () => {
    if (shuttleTiltRef.current) {
      shuttleTiltRef.current.style.transform =
        "perspective(1200px) translate3d(0px, 0px, 0) rotateX(0deg) rotateY(0deg)";
    }
    if (skyParallaxRef.current) {
      skyParallaxRef.current.style.transform =
        "translate3d(0px, 0px, 0) scale(1.02)";
    }
  };

  return (
    <section
      ref={sectionRef}
      id={HERO_CONFIG.id}
      data-theme="light"
      aria-label="Feathers Badminton Opening Hero"
      className="relative w-full overflow-hidden bg-white text-[#152232] px-2.5 sm:px-4 lg:px-5 pt-1.5 sm:pt-2 pb-2 sm:pb-2.5"
    >
      {/* Framed Immersive Rounded Atmospheric Canvas — 85–90% of available viewport beneath the header */}
      <div
        ref={stageRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={`hero-stage-shell relative w-full min-h-[536px] min-[375px]:min-h-[min(520px,86svh)] min-[375px]:h-[clamp(500px,86svh,680px)] sm:h-[clamp(600px,88svh,820px)] lg:min-h-[580px] lg:h-[clamp(580px,91svh,900px)] rounded-[24px] sm:rounded-[32px] lg:rounded-[36px] overflow-hidden bg-[#CBE0F0] shadow-[0_24px_70px_rgba(17,28,40,0.08)] border border-[#BBD4E8]/60 flex flex-col justify-between`}
      >
        {/* ─── ENTRANCE CURTAIN PANELS (slide outward on mount) ─── */}
        {!reducedMotion && !curtainDone && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-40 flex overflow-hidden"
          >
            <div
              ref={curtainLeftRef}
              className="h-full w-1/2 bg-[#162332] border-r border-white/15 will-change-transform"
              style={{
                background:
                  "linear-gradient(135deg, #111C28 0%, #1E2E3E 100%)",
              }}
            />
            <div
              ref={curtainRightRef}
              className="h-full w-1/2 bg-[#162332] border-l border-white/15 will-change-transform"
              style={{
                background:
                  "linear-gradient(225deg, #111C28 0%, #1E2E3E 100%)",
              }}
            />
          </div>
        )}

        {/* ─── LAYER 1: PALE BLUE SKY, SNOWY PEAKS & CLOUD SEA ─── */}
        <div
          ref={skyParallaxRef}
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none select-none transition-transform duration-500 ease-out"
          style={{ transform: "scale(1.02)" }}
        >
          <Image
            src={assetUrl("/hero/alpine-sky-bg.jpg")}
            alt="Pale glacier-blue atmospheric sky over distant snow-capped mountain peaks and morning clouds"
            fill
            priority
            fetchPriority="high"
            sizes="100vw"
            quality={82}
            className="object-cover object-center"
          />
        </div>

        {/* Soft atmospheric top daylight tint & lower mist readability ramp */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "linear-gradient(180deg, rgba(190,220,242,0.26) 0%, rgba(218,236,248,0.06) 34%, rgba(244,248,252,0.44) 64%, rgba(255,255,255,0.92) 86%, rgba(255,255,255,0.98) 100%)",
          }}
        />

        {/* Gentle horizontal drifting cloud wisps */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-[-10%] bottom-[22%] h-[28%] blur-2xl ${
            reducedMotion || !heroInView ? "opacity-75" : "hero-mist-drift"
          }`}
          style={{
            background:
              "radial-gradient(ellipse 46% 65% at 28% 58%, rgba(255,255,255,0.82) 0%, rgba(255,255,255,0) 72%), radial-gradient(ellipse 52% 60% at 74% 52%, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0) 74%)",
          }}
        />

        {/* Top Spacer Clearing the Floating Two-Row Navigation Capsule */}
        <div className="hero-top-spacer h-[132px] min-[375px]:h-[104px] sm:h-[110px] lg:h-[104px] shrink-0" aria-hidden="true" />

        {/* ─── LAYER 2 & 3: OVERSIZED "FEATHERS" DISPLAY WORDMARK + FLOATING 3D SHUTTLECOCK ─── */}
        <div className="relative flex-1 w-full min-w-0 flex flex-col items-center justify-center px-3 sm:px-6 min-h-0">
          {/* Center Stage Wrapper */}
          <div className="relative w-full min-w-0 max-w-[1360px] flex flex-col items-center justify-center">
            {/* Scroll-Linked Split Layer: "FEAT" | "HERS" (Parts Outward on Scroll) */}
            <div className="relative z-20 w-full flex flex-col items-center justify-center">
              {/* Oversized Bold Charcoal-Navy Typography In Front of the Shuttlecock */}
              <div
                aria-hidden="true"
                className={`relative w-full max-w-full flex justify-center select-none pointer-events-none ${
                  reducedMotion ? "" : "hero-title-reveal"
                }`}
              >
                <span
                  className="hero-wordmark-span font-extrabold uppercase tracking-[-0.045em] leading-[0.84] text-center whitespace-nowrap flex items-center justify-center max-w-full text-[#1E2E3E]/90"
                  style={{
                    fontFamily:
                      'var(--font-inter-tight), "Inter Tight", sans-serif',
                    fontSize: "clamp(40px, 14.4vw, 240px)",
                  }}
                >
                  <span ref={wordingLeftRef} className="inline-block will-change-transform">
                    FEAT
                  </span>
                  <span ref={wordingRightRef} className="inline-block will-change-transform">
                    HERS
                  </span>
                </span>
              </div>
            </div>

            {/* Soft Foreground Mist Layer Veiling the Lower Base of Typography */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-[-6%] bottom-[-14%] h-[42%] z-[15] blur-xl"
              style={{
                background:
                  "radial-gradient(ellipse 65% 65% at 50% 62%, rgba(255,255,255,0.88) 0%, rgba(255,255,255,0.42) 48%, rgba(255,255,255,0) 78%)",
              }}
            />

            {/* CENTRAL FLOATING NATURAL FEATHER SHUTTLECOCK BEHIND "FEATHERS" (Moves Up on Scroll) */}
            <div
              ref={shuttleScrollRef}
              className="relative sm:absolute inset-0 z-10 flex items-center justify-center pointer-events-none mt-1 sm:mt-4 lg:mt-3 will-change-transform"
            >
              <div
                ref={shuttleTiltRef}
                className="relative flex items-center justify-center transition-transform duration-300 ease-out"
                style={{ willChange: "transform" }}
              >
                {/* Grounded Atmospheric Depth Shadow */}
                <div
                  aria-hidden="true"
                  className="absolute bottom-[4%] left-1/2 -translate-x-1/2 w-[54%] h-[28px] rounded-full blur-xl opacity-35"
                  style={{
                    background:
                      "radial-gradient(ellipse at center, rgba(17,28,40,0.45) 0%, rgba(17,28,40,0) 75%)",
                  }}
                />

                {/* Soft Studio Daylight Rim Halo Around Natural Feathers */}
                <div
                  aria-hidden="true"
                  className="absolute inset-6 rounded-full blur-2xl opacity-55"
                  style={{
                    background:
                      "radial-gradient(circle at 46% 42%, rgba(255,255,255,0.92) 0%, rgba(196,222,242,0.3) 50%, transparent 74%)",
                  }}
                />

                <div className={reducedMotion || !heroInView ? "" : "hero-racket-float"}>
                  <Image
                    src={assetUrl("/hero/natural-feather-shuttle.png")}
                    alt="Floating tournament natural white goose-feather badminton shuttlecock with textured leather cork and dark collar band"
                    width={733}
                    height={744}
                    priority
                    fetchPriority="high"
                    sizes="(max-width: 640px) 220px, (max-width: 1024px) 280px, 380px"
                    quality={85}
                    className="hero-shuttle-img h-[126px] min-[375px]:h-[190px] sm:h-[260px] lg:h-[clamp(235px,35svh,360px)] w-auto object-contain"
                    style={{
                      filter:
                        "contrast(1.03) drop-shadow(0 18px 26px rgba(17, 28, 40, 0.14)) drop-shadow(0 4px 10px rgba(17, 28, 40, 0.08))",
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ─── LAYER 4: BOTTOM-CENTER EDITORIAL COPY & DUAL CTAs ─── */}
        <div
          className={`hero-bottom-copy relative z-30 w-full min-w-0 max-w-[780px] mx-auto px-4 sm:px-6 pb-6 sm:pb-8 lg:pb-9 text-center space-y-2.5 sm:space-y-3 ${
            reducedMotion ? "" : "hero-title-reveal"
          }`}
        >
          <h1
            className="text-[23px] min-[390px]:text-[26px] sm:text-[34px] lg:text-[42px] xl:text-[44px] font-bold tracking-[-0.03em] leading-[1.1] text-[#111C28] max-w-[21ch] mx-auto text-balance"
            style={{
              fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
            }}
          >
            Precision in Every Rally. Power in Every Shot.
          </h1>

          <p className="text-[14px] sm:text-[15.5px] lg:text-[16.5px] leading-[1.5] text-[#2C3B4D] font-normal max-w-[44ch] mx-auto">
            Premium badminton equipment for every level of play.
          </p>

          <div className="pt-2 sm:pt-3 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
            <TransitionLink
              href="/collections/racquets"
              className="group btn-brand-primary w-full sm:w-auto sm:min-w-[196px] !h-[46px] sm:!h-[48px] !px-7 sm:!px-8 !text-[12px] sm:!text-[12.5px] shadow-[0_10px_24px_rgba(17,28,40,0.20)] hover:shadow-[0_14px_28px_rgba(17,28,40,0.26)] hover:-translate-y-0.5"
            >
              <span>Shop Equipment</span>
              <ArrowRight
                size={15}
                strokeWidth={2}
                className="transition-transform duration-200 group-hover:translate-x-0.5"
              />
            </TransitionLink>

            <TransitionLink
              href="/racket-finder"
              className="btn-brand-secondary w-full sm:w-auto sm:min-w-[184px] !h-[46px] sm:!h-[48px] !px-7 sm:!px-8 !text-[12px] sm:!text-[12.5px] !bg-white/95 border-[#162332]/25 hover:!bg-white hover:border-[#162332] hover:-translate-y-0.5"
            >
              <span>Find My Racket</span>
            </TransitionLink>
          </div>
        </div>
      </div>
    </section>
  );
}
