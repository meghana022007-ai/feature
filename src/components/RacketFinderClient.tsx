"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  Compass,
  Eye,
  GitCompareArrows,
  Heart,
  Info,
  Layers,
  RotateCcw,
  Scale,
  Shield,
  ShoppingBag,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trophy,
  User,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { MOTION } from "@/config/site";
import { PRODUCTS, Product, formatINR, getProductBySlug } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";
import { QuickViewDrawer } from "@/components/QuickViewDrawer";
import {
  FilterableProduct,
  createEmptyFilterState,
  filterAndSortProducts,
  mapFilterableToQuickViewProduct,
  mapStaticProductToFilterable,
  serializeCollectionFilterParams,
} from "@/lib/collectionFilter";
import {
  BUDGET_BRACKETS,
  BalanceAnswer,
  BudgetId,
  FINDER_OPTIONS,
  FinderAnswers,
  FlexAnswer,
  PRIMARY_BUDGET_BRACKETS,
  PlayingFormatAnswer,
  PlayingLevelAnswer,
  PlayingStyleAnswer,
  RacketRecommendation,
  WeightAnswer,
  isProductPurchasable,
  recommendRackets,
} from "@/lib/racketFinder";

const STATIC_RACQUETS: FilterableProduct[] = PRODUCTS.filter(
  (p) => p.category === "racquets"
).map(mapStaticProductToFilterable);

type FinderStage = "intro" | "quiz" | "results";

interface QuizStepMeta {
  step: number;
  key: "level" | "format" | "style" | "equipment" | "budget";
  shortLabel: string;
  prompt: string;
  subtitle: string;
}

const QUIZ_STEPS: readonly QuizStepMeta[] = [
  {
    step: 1,
    key: "level",
    shortLabel: "Experience",
    prompt: "What is your playing experience?",
    subtitle:
      "Helps match frame forgiveness and shaft responsiveness to your swing speed.",
  },
  {
    step: 2,
    key: "format",
    shortLabel: "Format",
    prompt: "Which format do you play most often?",
    subtitle:
      "Doubles rewards rapid swing speed; singles favours rear-court power and stability.",
  },
  {
    step: 3,
    key: "style",
    shortLabel: "Style",
    prompt: "How would you describe your playing style?",
    subtitle:
      "Guides balance distribution and shot-control characteristics.",
  },
  {
    step: 4,
    key: "equipment",
    shortLabel: "Specs",
    prompt: "Do you have preferred racket specifications?",
    subtitle:
      "Choose preferred weight, balance or shaft feel — or keep No preference to let your playing profile lead.",
  },
  {
    step: 5,
    key: "budget",
    shortLabel: "Budget",
    prompt: "What is your preferred budget range?",
    subtitle:
      "Matches live FEATHERS store pricing and current online availability in ₹.",
  },
];

function getOptionIcon(
  group: "level" | "format" | "style",
  value: string
): React.ComponentType<{ size?: number; className?: string }> {
  if (group === "level") {
    if (value === "Beginner") return Sparkles;
    if (value === "Intermediate") return Layers;
    if (value === "Advanced") return Award;
    return Trophy;
  }
  if (group === "format") {
    if (value === "Singles") return User;
    if (value === "Doubles") return Users;
    return Shuffle;
  }
  if (value === "Attacking") return Zap;
  if (value === "Defensive") return Shield;
  if (value === "Control-oriented") return Target;
  return Compass;
}

function buildTransformStyle(
  tf: FilterableProduct["devImageTransform"]
): React.CSSProperties | undefined {
  if (!tf) return undefined;
  return {
    transform: `${tf.rotateDeg ? `rotate(${tf.rotateDeg}deg) ` : ""}scale(${tf.scale ?? 1})`,
    ...(tf.whiteLift ? { filter: "brightness(1.06) contrast(1.05)" } : {}),
  };
}

function resolveRecommendationImage(
  product: FilterableProduct,
  fallback?: Product
): string {
  return product.images[0] || fallback?.front || "";
}

function formatSpecChip(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (key === "head heavy") return "Head-heavy";
  if (key === "head light") return "Head-light";
  if (key === "even balance") return "Even balance";
  if (key === "extra stiff") return "Extra stiff";
  return raw;
}

function resolveDefaultVariant(
  rec: RacketRecommendation
) {
  const p = rec.product;
  if (rec.recommendedWeightVariant) {
    const matched = p.variants.find(
      (v) => v.sizeLabel === rec.recommendedWeightVariant && v.inStock
    );
    if (matched) return matched;
  }
  return (
    p.variants.find((v) => v.inStock && v.availableOnline > 0) ??
    p.variants[0]
  );
}

export function RacketFinderClient() {
  const {
    reducedMotion,
    addToBag,
    wishlistSlugs,
    toggleWishlist,
    compareSlugs,
    isCompared: isSlugCompared,
    toggleCompare,
    openCompare,
  } = useMotionContext();

  const [racquetsPool, setRacquetsPool] = useState<FilterableProduct[]>(
    process.env.NEXT_PUBLIC_GITHUB_PAGES === "true" ? STATIC_RACQUETS : []
  );
  const [liveSynced, setLiveSynced] = useState(false);

  const [stage, setStage] = useState<FinderStage>("intro");
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<FinderAnswers>({
    weight: "No preference",
    balance: "No preference",
    flex: "No preference",
  });
  const [stepValidationMsg, setStepValidationMsg] = useState<string | null>(
    null
  );
  const [addedSlug, setAddedSlug] = useState<string | null>(null);
  const [selectedVariantBySlug, setSelectedVariantBySlug] = useState<
    Record<string, string>
  >({});
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(
    null
  );

  // Sync live racket prices, variants and stock counts
  useEffect(() => {
    let active = true;
    fetch("/api/products?category=racquets", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.products)) return;
        const dbRacquets = (json.products as FilterableProduct[]).filter(
          (p) => p.category === "racquets"
        );
        if (dbRacquets.length > 0) {
          setRacquetsPool(dbRacquets);
          setLiveSynced(true);
        }
      })
      .catch(() => {
        // Retain static catalogue cleanly offline
      });
    return () => {
      active = false;
    };
  }, []);

  const currentStep = QUIZ_STEPS[stepIndex];

  const isCurrentStepValid = useMemo(() => {
    switch (currentStep.key) {
      case "level":
        return Boolean(answers.level);
      case "format":
        return Boolean(answers.format);
      case "style":
        return Boolean(answers.style);
      case "equipment":
        return Boolean(answers.weight && answers.balance && answers.flex);
      case "budget":
        return Boolean(answers.budget);
    }
  }, [answers, currentStep.key]);

  const progressPct =
    stage === "results"
      ? 100
      : Math.round(((stepIndex + 1) / QUIZ_STEPS.length) * 100);

  const budgetCounts = useMemo(() => {
    const map = new Map<BudgetId, number>();
    for (const bracket of PRIMARY_BUDGET_BRACKETS) {
      const count = racquetsPool.filter((p) => {
        const priceInr = (p.pricePaise / 100);
        if (typeof bracket.min === "number" && priceInr < bracket.min) {
          return false;
        }
        if (typeof bracket.max === "number" && priceInr > bracket.max) {
          return false;
        }
        return true;
      }).length;
      map.set(bracket.id, count);
    }
    return map;
  }, [racquetsPool]);

  const result = useMemo(
    () => recommendRackets(racquetsPool, answers),
    [racquetsPool, answers]
  );

  const viewAllMatching = useMemo(() => {
    const baseState = createEmptyFilterState("racquets");
    baseState.inStockOnly = true;
    if (typeof result.budgetBracket.min === "number") {
      baseState.minPrice = result.budgetBracket.min;
    }
    if (typeof result.budgetBracket.max === "number") {
      baseState.maxPrice = result.budgetBracket.max;
    }

    const strictState = {
      ...baseState,
      weights:
        answers.weight && answers.weight !== "No preference"
          ? [answers.weight]
          : [],
      balances:
        answers.balance &&
        answers.balance !== "No preference" &&
        answers.balance !== "Not Sure"
          ? [answers.balance]
          : [],
      flexes:
        answers.flex &&
        answers.flex !== "No preference" &&
        answers.flex !== "Not Sure"
          ? [answers.flex]
          : [],
    };

    const strictCount = filterAndSortProducts(racquetsPool, strictState).products.length;
    if (strictCount > 0) {
      const qs = serializeCollectionFilterParams(strictState).toString();
      return {
        href: qs ? `/collections/racquets?${qs}` : "/collections/racquets",
        count: strictCount,
        strictApplied: true,
      };
    }

    const budgetCount = filterAndSortProducts(racquetsPool, baseState).products.length;
    if (budgetCount > 0) {
      const qs = serializeCollectionFilterParams(baseState).toString();
      return {
        href: qs ? `/collections/racquets?${qs}` : "/collections/racquets",
        count: budgetCount,
        strictApplied: false,
      };
    }

    const allInStockCount = racquetsPool.filter(isProductPurchasable).length;
    const qs = serializeCollectionFilterParams({
      ...createEmptyFilterState("racquets"),
      inStockOnly: true,
    }).toString();
    return {
      href: qs ? `/collections/racquets?${qs}` : "/collections/racquets",
      count: allInStockCount,
      strictApplied: false,
    };
  }, [answers.balance, answers.flex, answers.weight, racquetsPool, result.budgetBracket]);

  const landingShowcase = useMemo(() => {
    const preferredBrands = ["Yonex", "Li-Ning", "Victor"];
    const picked: FilterableProduct[] = [];
    const seen = new Set<string>();
    for (const brand of preferredBrands) {
      const candidate = racquetsPool
        .filter(
          (p) =>
            p.brand.toLowerCase() === brand.toLowerCase() &&
            p.inStock &&
            p.images.length > 0 &&
            !seen.has(p.slug)
        )
        .sort((a, b) => b.pricePaise - a.pricePaise)[0];
      if (candidate) {
        picked.push(candidate);
        seen.add(candidate.slug);
      }
    }
    if (picked.length < 3) {
      for (const p of racquetsPool) {
        if (picked.length >= 3) break;
        if (p.inStock && p.images.length > 0 && !seen.has(p.slug)) {
          picked.push(p);
          seen.add(p.slug);
        }
      }
    }
    return picked;
  }, [racquetsPool]);

  const handleStartFinder = () => {
    setStage("quiz");
    setStepIndex(0);
    setStepValidationMsg(null);
  };

  const handleContinue = () => {
    if (!isCurrentStepValid) {
      setStepValidationMsg("Select an option to continue.");
      return;
    }
    setStepValidationMsg(null);
    if (stepIndex < QUIZ_STEPS.length - 1) {
      setStepIndex((i) => i + 1);
    } else {
      setStage("results");
    }
  };

  const handleBack = () => {
    setStepValidationMsg(null);
    if (stage === "results") {
      setStage("quiz");
      setStepIndex(QUIZ_STEPS.length - 1);
      return;
    }
    if (stepIndex > 0) {
      setStepIndex((i) => i - 1);
    } else {
      setStage("intro");
    }
  };

  const handleReset = () => {
    setAnswers({
      weight: "No preference",
      balance: "No preference",
      flex: "No preference",
    });
    setStepIndex(0);
    setStepValidationMsg(null);
    setStage("quiz");
  };

  const isStepAccessible = (idx: number): boolean => {
    const stepKey = QUIZ_STEPS[idx].key;
    if (idx <= stepIndex) return true;
    if (stepKey === "format") return Boolean(answers.level);
    if (stepKey === "style") return Boolean(answers.level && answers.format);
    if (stepKey === "equipment") {
      return Boolean(answers.level && answers.format && answers.style);
    }
    if (stepKey === "budget") {
      return Boolean(answers.level && answers.format && answers.style);
    }
    return false;
  };

  const handleAddRecommendedToBag = (rec: RacketRecommendation) => {
    const product = rec.product;
    if (!product.inStock || product.totalAvailable <= 0) return;

    const preferredVarId = selectedVariantBySlug[product.slug];
    const chosenVariant =
      (preferredVarId
        ? product.variants.find((v) => v.id === preferredVarId)
        : undefined) ?? resolveDefaultVariant(rec);

    if (chosenVariant && !chosenVariant.inStock) return;

    const staticProd = getProductBySlug(product.slug);
    const priceInr = (chosenVariant?.pricePaise ?? product.pricePaise) / 100;

    addToBag({
      slug: product.slug,
      variantId: chosenVariant?.id,
      sku: chosenVariant?.sku,
      category: "racquets",
      name: product.name,
      brand: product.brand,
      price: priceInr,
      racketPrice: priceInr,
      image: resolveRecommendationImage(product, staticProd),
      size:
        chosenVariant?.sizeLabel ?? staticProd?.sizes[0]?.label ?? "4U / G5",
      colour:
        chosenVariant?.colourName ??
        staticProd?.colours[0]?.name ??
        "Standard",
      quantity: 1,
    });

    setAddedSlug(product.slug);
    window.setTimeout(() => {
      setAddedSlug((curr) => (curr === product.slug ? null : curr));
    }, 1800);
  };

  const budgetLabel =
    BUDGET_BRACKETS.find((b) => b.id === answers.budget)?.label ??
    "Any budget";

  const bestMatch = result.recommendations[0] ?? null;
  const alternativeMatches = result.recommendations.slice(1);

  return (
    <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 space-y-8">
      {/* Stage 1: Landing Introduction */}
      {stage === "intro" && (
        <div className="space-y-8">
          <section className="rounded-2xl border border-[#111C28]/12 bg-[#F7F8FA] p-6 sm:p-8 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <nav
                aria-label="Breadcrumb"
                className="text-[12px] text-[#475569] flex items-center gap-1.5"
              >
                <TransitionLink
                  href="/"
                  className="hover:text-[#111C28] transition-colors"
                >
                  Home
                </TransitionLink>
                <span aria-hidden="true">/</span>
                <span className="text-[#111C28] font-medium">
                  Smart Racket Finder
                </span>
              </nav>

              <div className="space-y-3">
                <h1
                  className="text-[32px] sm:text-[42px] lg:text-[48px] font-bold tracking-[-0.03em] leading-[1.08] text-[#111C28]"
                  style={{
                    fontFamily:
                      'var(--font-inter-tight), "Inter Tight", sans-serif',
                  }}
                >
                  Find the right racket for your game.
                </h1>
                <p className="text-[15px] sm:text-[16.5px] text-[#475569] max-w-xl leading-relaxed">
                  Answer five short questions about your experience, format,
                  playing style, feel preferences and budget to compare rackets
                  matched directly against our live catalogue.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleStartFinder}
                  className="min-h-[48px] px-7 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <span>Find my racket</span>
                  <ArrowRight size={15} />
                </button>
                <TransitionLink
                  href="/collections/racquets"
                  className="min-h-[48px] px-6 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[#111C28] text-[14px] font-semibold inline-flex items-center transition-colors"
                >
                  Browse all rackets
                </TransitionLink>
              </div>

              <p className="text-[12.5px] text-[#475569]">
                No sign-in required · Matches real specifications and live stock
                across {racquetsPool.length} rackets
              </p>
            </div>

            {/* Product-focused visual composition using existing catalogue assets */}
            <div className="lg:col-span-6 grid grid-cols-3 gap-3 sm:gap-4 items-stretch">
              {landingShowcase.map((racket) => {
                const fallback = getProductBySlug(racket.slug);
                const imgSrc = resolveRecommendationImage(racket, fallback);
                const priceInr = (racket.pricePaise / 100);
                return (
                  <TransitionLink
                    key={racket.slug}
                    href={`/products/${racket.slug}`}
                    className="group rounded-2xl border border-[#111C28]/10 bg-white p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 hover:border-[#111C28]/25 transition-colors"
                  >
                    <div className="relative aspect-[10/11] w-full bg-[#F2F4F7] rounded-xl overflow-hidden p-2.5">
                      {imgSrc && (
                        <Image
                          src={imgSrc}
                          unoptimized={/^https?:\/\//i.test(imgSrc)}
                          alt={`${racket.brand} ${racket.name}`}
                          fill
                          sizes="(max-width: 1024px) 28vw, 190px"
                          priority
                          style={buildTransformStyle(racket.devImageTransform)}
                          className="object-contain object-center transition-transform duration-300 group-hover:scale-[1.05]"
                        />
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] font-medium text-[#475569] truncate">
                        {[racket.specs.balance, racket.specs.flex].filter(Boolean).join(" · ") || racket.brand}
                      </p>
                      <p className="text-[13px] font-semibold text-[#111C28] truncate">
                        {racket.name}
                      </p>
                      <p className="text-[12.5px] font-bold text-[#162332] tabular-nums">
                        {formatINR(priceInr)}
                      </p>
                    </div>
                  </TransitionLink>
                );
              })}
            </div>
          </section>

          {/* Concise Process Overview */}
          <section
            aria-label="How recommendations work"
            className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5"
          >
            {[
              {
                icon: Layers,
                title: "1. Share how you play",
                desc: "Tell us your experience level, whether you play singles or doubles, and your natural court style.",
              },
              {
                icon: Scale,
                title: "2. Optional spec preferences",
                desc: "Pick weight, balance and shaft stiffness if you know what you like — or choose No preference.",
              },
              {
                icon: Wallet,
                title: "3. Budget & live stock match",
                desc: "Every match is ranked from actual catalogue specifications, current pricing and available variants.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-[#111C28]/10 bg-white p-5 space-y-2.5"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#F7F8FA] border border-[#111C28]/10 inline-flex items-center justify-center text-[#162332]">
                    <Icon size={17} />
                  </span>
                  <h2 className="text-[15.5px] font-bold text-[#111C28]">
                    {item.title}
                  </h2>
                  <p className="text-[13.5px] text-[#475569] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </section>
        </div>
      )}

      {/* Stage 2 & 3 Shared Header & Progress Bar */}
      {stage !== "intro" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#111C28]/10">
            <div className="space-y-1.5">
              <nav
                aria-label="Breadcrumb"
                className="text-[12px] text-[#475569] flex items-center gap-1.5"
              >
                <TransitionLink
                  href="/"
                  className="hover:text-[#111C28] transition-colors"
                >
                  Home
                </TransitionLink>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => setStage("intro")}
                  className="hover:text-[#111C28] transition-colors cursor-pointer"
                >
                  Smart Racket Finder
                </button>
                <span aria-hidden="true">/</span>
                <span className="text-[#111C28] font-medium">
                  {stage === "results" ? "Recommendations" : currentStep.shortLabel}
                </span>
              </nav>

              <h1
                className="text-[26px] sm:text-[32px] font-bold tracking-[-0.025em] leading-[1.12] text-[#111C28]"
                style={{
                  fontFamily:
                    'var(--font-inter-tight), "Inter Tight", sans-serif',
                }}
              >
                {stage === "results"
                  ? "Recommended rackets for your game"
                  : "Smart Racket Finder"}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {compareSlugs.length > 0 && (
                <button
                  type="button"
                  onClick={openCompare}
                  className="min-h-[40px] px-4 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[12.5px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <GitCompareArrows size={14} />
                  <span>Compare ({compareSlugs.length})</span>
                </button>
              )}
              <TransitionLink
                href="/collections/racquets"
                className="min-h-[40px] px-4 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[12.5px] font-semibold text-[#111C28] inline-flex items-center transition-colors"
              >
                Browse all rackets
              </TransitionLink>
            </div>
          </div>

          {/* Step Progress Bar & Navigation Pills */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[12.5px] font-medium text-[#475569]">
              <span>
                {stage === "results"
                  ? "All 5 steps completed"
                  : `Step ${currentStep.step} of ${QUIZ_STEPS.length}: ${currentStep.shortLabel}`}
              </span>
              <span className="tabular-nums">{progressPct}%</span>
            </div>

            <div
              className="h-2 w-full rounded-full bg-[#F2F4F7] overflow-hidden"
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full bg-[#162332] transition-all duration-300 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-0.5">
              {QUIZ_STEPS.map((q, idx) => {
                const isCurrent = stage === "quiz" && idx === stepIndex;
                const accessible = isStepAccessible(idx);
                let stepValueLabel = "";
                if (q.key === "level" && answers.level) stepValueLabel = answers.level;
                if (q.key === "format" && answers.format) stepValueLabel = answers.format;
                if (q.key === "style" && answers.style) stepValueLabel = answers.style;
                if (q.key === "equipment" && answers.weight) {
                  const chosen = [
                    answers.weight !== "No preference" ? answers.weight : null,
                    answers.balance !== "No preference" ? answers.balance : null,
                    answers.flex !== "No preference" ? answers.flex : null,
                  ].filter(Boolean);
                  stepValueLabel =
                    chosen.length > 0 ? chosen.join(" · ") : "Specs";
                }
                if (q.key === "budget" && answers.budget) {
                  stepValueLabel = budgetLabel;
                }

                return (
                  <button
                    key={q.key}
                    type="button"
                    disabled={!accessible}
                    onClick={() => {
                      setStage("quiz");
                      setStepIndex(idx);
                      setStepValidationMsg(null);
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-full border text-[12px] font-medium transition-colors ${
                      isCurrent
                        ? "bg-[#162332] text-white border-[#162332] font-semibold cursor-pointer"
                        : accessible
                        ? "bg-[#F7F8FA] text-[#111C28] border-[#111C28]/15 hover:border-[#111C28] cursor-pointer"
                        : "bg-white text-[#94A3B8] border-[#111C28]/10 cursor-not-allowed"
                    }`}
                  >
                    {idx + 1}. {stepValueLabel || q.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {/* Stage 2: Questionnaire */}
            {stage === "quiz" ? (
              <motion.section
                key={`step-${currentStep.key}`}
                initial={{ opacity: 0, y: reducedMotion ? 0 : 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reducedMotion ? 0 : -6 }}
                transition={{
                  duration: reducedMotion ? 0.05 : MOTION.durations.micro,
                  ease: MOTION.easeMotion,
                }}
                aria-label={currentStep.prompt}
                className="rounded-2xl border border-[#111C28]/12 bg-[#F7F8FA] p-5 sm:p-8 lg:p-10 max-w-4xl mx-auto space-y-7"
              >
                <div className="space-y-2 max-w-2xl">
                  <p className="text-[12px] font-semibold text-[#475569]">
                    Step {currentStep.step} of {QUIZ_STEPS.length}
                  </p>
                  <h2
                    className="text-[22px] sm:text-[28px] font-bold tracking-[-0.02em] leading-tight text-[#111C28]"
                    style={{
                      fontFamily:
                        'var(--font-inter-tight), "Inter Tight", sans-serif',
                    }}
                  >
                    {currentStep.prompt}
                  </h2>
                  <p className="text-[13.5px] sm:text-[14.5px] text-[#475569]">
                    {currentStep.subtitle}
                  </p>
                </div>

                {/* Single-select option grids for Steps 1, 2, 3 */}
                {(currentStep.key === "level" ||
                  currentStep.key === "format" ||
                  currentStep.key === "style") && (() => {
                  const singleStepKey = currentStep.key;
                  return (
                  <div
                    className={`grid grid-cols-1 ${
                      singleStepKey === "format"
                        ? "sm:grid-cols-3"
                        : "sm:grid-cols-2"
                    } gap-3.5`}
                  >
                    {FINDER_OPTIONS[singleStepKey].map((opt) => {
                      const isSelected = answers[singleStepKey] === opt.value;
                      const Icon = getOptionIcon(singleStepKey, opt.value);

                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setStepValidationMsg(null);
                            if (singleStepKey === "level") {
                              setAnswers((prev) => ({
                                ...prev,
                                level: opt.value as PlayingLevelAnswer,
                              }));
                            } else if (singleStepKey === "format") {
                              setAnswers((prev) => ({
                                ...prev,
                                format: opt.value as PlayingFormatAnswer,
                              }));
                            } else {
                              setAnswers((prev) => ({
                                ...prev,
                                style: opt.value as PlayingStyleAnswer,
                              }));
                            }
                            if (stepIndex < QUIZ_STEPS.length - 1) {
                              setStepIndex((i) => i + 1);
                            }
                          }}
                          className={`text-left rounded-2xl border p-5 transition-all flex items-start gap-3.5 cursor-pointer ${
                            isSelected
                              ? "border-[#162332] bg-white ring-1 ring-[#162332]/20 shadow-xs"
                              : "border-[#111C28]/12 bg-white hover:border-[#111C28]/35"
                          }`}
                        >
                          <span
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? "bg-[#162332] border-[#162332] text-white"
                                : "bg-[#F7F8FA] border-[#111C28]/10 text-[#162332]"
                            }`}
                          >
                            <Icon size={18} />
                          </span>

                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[15.5px] font-bold text-[#111C28]">
                                {opt.label}
                              </span>
                              {isSelected && (
                                <Check
                                  size={16}
                                  className="text-[#162332] shrink-0"
                                  strokeWidth={2.5}
                                />
                              )}
                            </div>
                            <p className="text-[13px] text-[#475569] leading-relaxed">
                              {opt.hint}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  );
                })()}

                {/* Step 4: Equipment Preferences (Weight, Balance, Shaft Flexibility) */}
                {currentStep.key === "equipment" && (
                  <div className="space-y-6">
                    {/* Racket Weight */}
                    <div className="space-y-2.5">
                      <div>
                        <h3 className="text-[15px] font-bold text-[#111C28]">
                          Racket weight
                        </h3>
                        <p className="text-[12.5px] text-[#475569]">
                          Lower U-numbers are slightly heavier (3U ≈ 88g) for more power; higher U-numbers (5U ≈ 78g) swing faster.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {FINDER_OPTIONS.weight.map((opt) => {
                          const selected = answers.weight === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setAnswers((prev) => ({
                                  ...prev,
                                  weight: opt.value as WeightAnswer,
                                }))
                              }
                              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer space-y-1 ${
                                selected
                                  ? "border-[#162332] bg-white ring-1 ring-[#162332]/20"
                                  : "border-[#111C28]/12 bg-white hover:border-[#111C28]/35"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[13.5px] font-bold text-[#111C28]">
                                  {opt.label}
                                </span>
                                {selected && (
                                  <Check
                                    size={14}
                                    className="text-[#162332] shrink-0"
                                  />
                                )}
                              </div>
                              <p className="text-[12px] text-[#475569] leading-snug">
                                {opt.hint}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Balance Type */}
                    <div className="space-y-2.5 pt-2 border-t border-[#111C28]/10">
                      <div>
                        <h3 className="text-[15px] font-bold text-[#111C28]">
                          Balance point
                        </h3>
                        <p className="text-[12.5px] text-[#475569]">
                          Where weight sits along the frame — affecting smash momentum versus swing agility.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {FINDER_OPTIONS.balance.map((opt) => {
                          const selected = answers.balance === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setAnswers((prev) => ({
                                  ...prev,
                                  balance: opt.value as BalanceAnswer,
                                }))
                              }
                              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer space-y-1 ${
                                selected
                                  ? "border-[#162332] bg-white ring-1 ring-[#162332]/20"
                                  : "border-[#111C28]/12 bg-white hover:border-[#111C28]/35"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[13.5px] font-bold text-[#111C28]">
                                  {opt.label}
                                </span>
                                {selected && (
                                  <Check
                                    size={14}
                                    className="text-[#162332] shrink-0"
                                  />
                                )}
                              </div>
                              <p className="text-[12px] text-[#475569] leading-snug">
                                {opt.hint}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Shaft Flexibility */}
                    <div className="space-y-2.5 pt-2 border-t border-[#111C28]/10">
                      <div>
                        <h3 className="text-[15px] font-bold text-[#111C28]">
                          Shaft flexibility
                        </h3>
                        <p className="text-[12.5px] text-[#475569]">
                          Flexible shafts help whip the shuttle on moderate swings; stiffer shafts respond sharply to fast swings.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {FINDER_OPTIONS.flex.map((opt) => {
                          const selected = answers.flex === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setAnswers((prev) => ({
                                  ...prev,
                                  flex: opt.value as FlexAnswer,
                                }))
                              }
                              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer space-y-1 ${
                                selected
                                  ? "border-[#162332] bg-white ring-1 ring-[#162332]/20"
                                  : "border-[#111C28]/12 bg-white hover:border-[#111C28]/35"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[13.5px] font-bold text-[#111C28]">
                                  {opt.label}
                                </span>
                                {selected && (
                                  <Check
                                    size={14}
                                    className="text-[#162332] shrink-0"
                                  />
                                )}
                              </div>
                              <p className="text-[12px] text-[#475569] leading-snug">
                                {opt.hint}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 5: Budget */}
                {currentStep.key === "budget" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {PRIMARY_BUDGET_BRACKETS.map((bracket) => {
                      const isSelected = answers.budget === bracket.id;
                      const matchCount = budgetCounts.get(bracket.id) ?? 0;

                      return (
                        <button
                          key={bracket.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setStepValidationMsg(null);
                            setAnswers((prev) => ({
                              ...prev,
                              budget: bracket.id,
                            }));
                            setStage("results");
                          }}
                          className={`text-left rounded-2xl border p-5 transition-all flex items-start justify-between gap-3.5 cursor-pointer ${
                            isSelected
                              ? "border-[#162332] bg-white ring-1 ring-[#162332]/20 shadow-xs"
                              : "border-[#111C28]/12 bg-white hover:border-[#111C28]/35"
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[15.5px] font-bold text-[#111C28] tabular-nums">
                                {bracket.label}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-[#F7F8FA] border border-[#111C28]/10 text-[11px] font-medium text-[#475569] tabular-nums">
                                {matchCount}{" "}
                                {matchCount === 1 ? "racket" : "rackets"}
                              </span>
                            </div>
                            <p className="text-[13px] text-[#475569] leading-relaxed">
                              {bracket.hint}
                            </p>
                          </div>

                          <span
                            className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                              isSelected
                                ? "bg-[#162332] text-white border-[#162332]"
                                : "border-[#111C28]/20 text-[#475569]"
                            }`}
                          >
                            {isSelected ? (
                              <Check size={14} strokeWidth={2.5} />
                            ) : (
                              <ArrowRight size={14} />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {stepValidationMsg && (
                  <p
                    role="alert"
                    className="text-[13px] font-medium text-red-700"
                  >
                    {stepValidationMsg}
                  </p>
                )}

                {/* Navigation Footer */}
                <div className="pt-5 border-t border-[#111C28]/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="min-h-[42px] px-4 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[13px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ArrowLeft size={14} />
                      <span>Back</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleReset}
                      className="min-h-[42px] px-3.5 rounded-xl text-[13px] font-medium text-[#475569] hover:text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RotateCcw size={13} />
                      <span>Reset</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!isCurrentStepValid}
                    onClick={handleContinue}
                    className="min-h-[44px] px-6 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <span>
                      {stepIndex === QUIZ_STEPS.length - 1
                        ? "View recommendations"
                        : "Continue"}
                    </span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </motion.section>
            ) : (
              /* Stage 3: Results Experience */
              <motion.section
                key="results-stage"
                initial={{ opacity: 0, y: reducedMotion ? 0 : 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reducedMotion ? 0 : -6 }}
                transition={{
                  duration: reducedMotion ? 0.05 : MOTION.durations.micro,
                  ease: MOTION.easeMotion,
                }}
                aria-label="Racket recommendations"
                className="space-y-8"
              >
                {/* Summary of Customer Preferences */}
                <div className="rounded-2xl border border-[#111C28]/12 bg-[#F7F8FA] p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2.5 flex-1 min-w-[260px]">
                      <div className="space-y-1">
                        <p className="text-[13px] font-semibold text-[#111C28]">
                          {result.totalBudgetMatches > result.recommendations.length
                            ? `Showing top ${result.recommendations.length} matches out of ${result.totalBudgetMatches} eligible rackets in ${budgetLabel}`
                            : result.totalBudgetMatches > 0
                            ? `Showing ${result.recommendations.length} matching ${
                                result.recommendations.length === 1
                                  ? "racket"
                                  : "rackets"
                              } in ${budgetLabel}`
                            : `No purchasable rackets in ${budgetLabel}`}
                          {liveSynced ? " · live stock" : ""}
                        </p>
                        <p className="text-[12px] text-[#475569]">
                          Criteria fit reflects how closely each racket&apos;s
                          catalogue specifications match your preferences — not a
                          guarantee of on-court performance.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2 text-[12px] font-medium text-[#111C28]">
                        {answers.level && (
                          <span className="px-3 py-1 rounded-full bg-white border border-[#111C28]/12">
                            Experience: {answers.level}
                          </span>
                        )}
                        {answers.format && (
                          <span className="px-3 py-1 rounded-full bg-white border border-[#111C28]/12">
                            Format: {answers.format}
                          </span>
                        )}
                        {answers.style && (
                          <span className="px-3 py-1 rounded-full bg-white border border-[#111C28]/12">
                            Style: {answers.style}
                          </span>
                        )}
                        {answers.weight && answers.weight !== "No preference" && (
                          <span className="px-3 py-1 rounded-full bg-white border border-[#111C28]/12">
                            Weight: {answers.weight}
                          </span>
                        )}
                        {answers.balance &&
                          answers.balance !== "No preference" &&
                          answers.balance !== "Not Sure" && (
                            <span className="px-3 py-1 rounded-full bg-white border border-[#111C28]/12">
                              Balance: {formatSpecChip(answers.balance)}
                            </span>
                          )}
                        {answers.flex &&
                          answers.flex !== "No preference" &&
                          answers.flex !== "Not Sure" && (
                            <span className="px-3 py-1 rounded-full bg-white border border-[#111C28]/12">
                              Shaft flex: {answers.flex}
                            </span>
                          )}
                        {(!answers.weight || answers.weight === "No preference") &&
                          (!answers.balance ||
                            answers.balance === "No preference" ||
                            answers.balance === "Not Sure") &&
                          (!answers.flex ||
                            answers.flex === "No preference" ||
                            answers.flex === "Not Sure") && (
                            <span className="px-3 py-1 rounded-full bg-white border border-[#111C28]/10 text-[#475569]">
                              Spec preferences: No preference
                            </span>
                          )}
                        <span className="px-3 py-1 rounded-full bg-white border border-[#111C28]/12">
                          Budget: {budgetLabel}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {viewAllMatching.count > 0 && (
                        <TransitionLink
                          href={viewAllMatching.href}
                          className="min-h-[40px] px-4 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span>
                            View all matching rackets ({viewAllMatching.count})
                          </span>
                          <ArrowRight size={13} />
                        </TransitionLink>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setStage("quiz");
                          setStepIndex(0);
                        }}
                        className="min-h-[40px] px-4 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[13px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <SlidersHorizontal size={13} />
                        <span>Edit preferences</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleReset}
                        className="min-h-[40px] px-4 rounded-xl border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[13px] font-medium text-[#475569] hover:text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <RotateCcw size={13} />
                        <span>Start over</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Honest Catalog Coverage Advisory if preferences exceed stocked spec tiers */}
                {result.catalogAdvisory && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-2.5 text-[13px] text-amber-950">
                    <Info
                      size={16}
                      className="text-amber-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{result.catalogAdvisory}</span>
                  </div>
                )}

                {bestMatch ? (
                  <div className="space-y-8">
                    {/* Best Suitable Racket Highlight Card */}
                    {(() => {
                      const rec = bestMatch;
                      const p = rec.product;
                      const staticProd = getProductBySlug(p.slug);
                      const imgSrc = resolveRecommendationImage(p, staticProd);
                      const selectedVariantId =
                        selectedVariantBySlug[p.slug] ??
                        resolveDefaultVariant(rec)?.id ??
                        "";
                      const activeVariant =
                        p.variants.find((v) => v.id === selectedVariantId) ??
                        resolveDefaultVariant(rec);
                      const priceInr = Math.round(
                        (activeVariant?.pricePaise ?? p.pricePaise) / 100
                      );
                      const compareInr =
                        p.compareAtPricePaise &&
                        p.compareAtPricePaise >
                          (activeVariant?.pricePaise ?? p.pricePaise)
                          ? (p.compareAtPricePaise / 100)
                          : null;
                      const discountPct = compareInr
                        ? Math.round(((compareInr - priceInr) / compareInr) * 100)
                        : null;
                      const isAvailable =
                        p.inStock &&
                        p.totalAvailable > 0 &&
                        (activeVariant ? activeVariant.inStock : true);
                      const isWishlisted = wishlistSlugs.includes(p.slug);
                      const isCompared = isSlugCompared(p.slug);
                      const isAdded = addedSlug === p.slug;

                      return (
                        <article className="rounded-2xl border-2 border-[#162332] bg-white overflow-hidden grid grid-cols-1 lg:grid-cols-12">
                          {/* Left Product Stage */}
                          <div className="lg:col-span-5 relative bg-[#F2F4F7] border-b lg:border-b-0 lg:border-r border-[#111C28]/10 p-3 sm:p-4 flex items-center justify-center min-h-[320px] sm:min-h-[390px] lg:min-h-[440px]">
                            <div className="absolute top-3.5 left-3.5 z-10 flex flex-wrap gap-2">
                              <span className="px-3 py-1 rounded-full bg-[#162332] text-white text-[11px] font-semibold">
                                Best match · {rec.matchScore}% criteria fit
                              </span>
                              {discountPct && discountPct > 0 && (
                                <span className="px-2.5 py-1 rounded-full bg-[#D95D39] text-white text-[11px] font-semibold tabular-nums">
                                  {discountPct}% OFF
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => toggleWishlist(p.slug)}
                              aria-label={
                                isWishlisted
                                  ? `Remove ${p.name} from wishlist`
                                  : `Save ${p.name} to wishlist`
                              }
                              aria-pressed={isWishlisted}
                              className={`absolute top-3.5 right-3.5 z-10 w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                                isWishlisted
                                  ? "bg-[#111C28] text-white border-[#111C28]"
                                  : "bg-white text-[#111C28] border-[#111C28]/15 hover:border-[#111C28]"
                              }`}
                            >
                              <Heart
                                size={15}
                                fill={isWishlisted ? "currentColor" : "none"}
                              />
                            </button>

                            <TransitionLink
                              href={`/products/${p.slug}`}
                              className="relative w-full h-[296px] sm:h-[372px] lg:h-[420px] flex items-center justify-center"
                            >
                              {imgSrc ? (
                                <Image
                                  src={imgSrc}
                                  unoptimized={/^https?:\/\//i.test(imgSrc)}
                                  alt={`${p.brand} ${p.name}`}
                                  fill
                                  sizes="(max-width: 1024px) 86vw, 420px"
                                  priority
                                  style={buildTransformStyle(p.devImageTransform)}
                                  className="object-contain object-center"
                                />
                              ) : staticProd ? (
                                <AccessoryArtwork
                                  product={staticProd}
                                  className="max-h-full max-w-full"
                                />
                              ) : null}
                            </TransitionLink>

                            <button
                              type="button"
                              onClick={() =>
                                setQuickViewProduct(
                                  staticProd ?? mapFilterableToQuickViewProduct(p)
                                )
                              }
                              className="absolute bottom-3.5 right-3.5 z-10 h-8 px-3 rounded-full border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[11.5px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Eye size={13} />
                              <span>Quick view</span>
                            </button>
                          </div>

                          {/* Right Spec & Rationale Panel */}
                          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5">
                            <div className="space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[12px] font-medium text-[#475569]">
                                  {p.brand} · {p.series}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                                    isAvailable
                                      ? "text-emerald-700"
                                      : "text-[#64748B]"
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      isAvailable
                                        ? "bg-emerald-600"
                                        : "bg-[#94A3B8]"
                                    }`}
                                    aria-hidden="true"
                                  />
                                  {isAvailable
                                    ? `In stock (${p.totalAvailable} available)`
                                    : "Out of stock"}
                                </span>
                              </div>

                              <div>
                                <h2
                                  className="text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#111C28]"
                                  style={{
                                    fontFamily:
                                      'var(--font-inter-tight), "Inter Tight", sans-serif',
                                  }}
                                >
                                  <TransitionLink
                                    href={`/products/${p.slug}`}
                                    className="hover:underline underline-offset-4"
                                  >
                                    {p.name}
                                  </TransitionLink>
                                </h2>

                                <div className="flex items-baseline gap-2.5 mt-2">
                                  <span className="text-[24px] font-bold text-[#111C28] tabular-nums">
                                    {formatINR(priceInr)}
                                  </span>
                                  {compareInr && (
                                    <span className="text-[14px] text-[#64748B] line-through tabular-nums">
                                      {formatINR(compareInr)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Key Specifications */}
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-[#111C28]/10 bg-[#F7F8FA] p-3.5 text-[12.5px]">
                                <div>
                                  <span className="block text-[11px] text-[#64748B]">
                                    Weight
                                  </span>
                                  <span className="font-semibold text-[#111C28]">
                                    {p.specs.weight || "Not specified"}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[11px] text-[#64748B]">
                                    Balance
                                  </span>
                                  <span className="font-semibold text-[#111C28]">
                                    {p.specs.balance
                                      ? formatSpecChip(p.specs.balance)
                                      : "Not specified"}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[11px] text-[#64748B]">
                                    Shaft flex
                                  </span>
                                  <span className="font-semibold text-[#111C28]">
                                    {p.specs.flex
                                      ? formatSpecChip(p.specs.flex)
                                      : "Not specified"}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[11px] text-[#64748B]">
                                    Level
                                  </span>
                                  <span className="font-semibold text-[#111C28]">
                                    {p.specs.level || "Not specified"}
                                  </span>
                                </div>
                              </div>

                              {/* Explainable Match Reasons */}
                              <div className="space-y-2.5">
                                <p className="text-[12.5px] font-semibold text-[#111C28]">
                                  Why this racket fits you
                                </p>
                                <ul className="space-y-1.5 text-[13px] text-[#475569]">
                                  {rec.reasons.map((reason) => (
                                    <li
                                      key={reason}
                                      className="flex items-start gap-2"
                                    >
                                      <Check
                                        size={14}
                                        className="text-emerald-700 shrink-0 mt-0.5"
                                      />
                                      <span>{reason}</span>
                                    </li>
                                  ))}
                                </ul>
                                {rec.comparisonTradeoff && (
                                  <p className="text-[12.5px] text-[#334155] bg-[#F7F8FA] border border-[#111C28]/10 rounded-lg px-3 py-2">
                                    Trade-off: {rec.comparisonTradeoff}
                                  </p>
                                )}
                                {rec.tradeoffNote && (
                                  <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                    Note: {rec.tradeoffNote}
                                  </p>
                                )}
                                <details className="group pt-0.5">
                                  <summary className="inline-flex items-center gap-1 text-[12px] font-medium text-[#475569] hover:text-[#111C28] cursor-pointer list-none select-none">
                                    <ChevronDown
                                      size={13}
                                      className="transition-transform group-open:rotate-180"
                                    />
                                    <span>How this fit score was calculated</span>
                                  </summary>
                                  <p className="mt-1.5 text-[12px] text-[#64748B] pl-4">
                                    Scored {rec.earnedPoints} / {rec.maxPoints}{" "}
                                    weighted specification points ({rec.matchScore}%
                                    preference compatibility across your chosen
                                    experience, format, playing style and
                                    optional spec filters; excludes criteria
                                    marked No preference).
                                  </p>
                                </details>
                              </div>
                            </div>

                            {/* Variant Selection & Shopping Actions */}
                            <div className="space-y-3 pt-4 border-t border-[#111C28]/10">
                              {p.variants.length > 0 && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <label
                                    htmlFor={`finder-var-${p.slug}`}
                                    className="text-[12.5px] font-medium text-[#475569]"
                                  >
                                    Weight &amp; grip:
                                  </label>
                                  <select
                                    id={`finder-var-${p.slug}`}
                                    value={activeVariant?.id ?? ""}
                                    onChange={(e) =>
                                      setSelectedVariantBySlug((prev) => ({
                                        ...prev,
                                        [p.slug]: e.target.value,
                                      }))
                                    }
                                    className="h-9 rounded-lg border border-[#111C28]/18 bg-[#F7F8FA] px-3 text-[12.5px] font-medium text-[#111C28] focus:outline-none focus:border-[#162332] cursor-pointer"
                                  >
                                    {p.variants.map((v) => (
                                      <option
                                        key={v.id}
                                        value={v.id}
                                        disabled={!v.inStock}
                                      >
                                        {v.title}
                                        {!v.inStock ? " (Out of stock)" : ""}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2.5">
                                <button
                                  type="button"
                                  disabled={!isAvailable}
                                  onClick={() => handleAddRecommendedToBag(rec)}
                                  className={`min-h-[44px] px-6 rounded-xl text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                                    isAdded
                                      ? "bg-emerald-700 text-white"
                                      : "bg-[#162332] hover:bg-[#111C28] text-white"
                                  }`}
                                >
                                  {isAdded ? (
                                    <>
                                      <Check size={15} />
                                      <span>Added to bag</span>
                                    </>
                                  ) : (
                                    <>
                                      <ShoppingBag size={15} />
                                      <span>
                                        {isAvailable
                                          ? "Add to bag"
                                          : "Out of stock"}
                                      </span>
                                    </>
                                  )}
                                </button>

                                <TransitionLink
                                  href={`/products/${p.slug}`}
                                  className="min-h-[44px] px-5 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[13.5px] font-semibold text-[#111C28] inline-flex items-center transition-colors"
                                >
                                  View details
                                </TransitionLink>

                                <button
                                  type="button"
                                  aria-pressed={isCompared}
                                  onClick={() => toggleCompare(p.slug)}
                                  className={`min-h-[44px] px-4 rounded-xl border text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                    isCompared
                                      ? "bg-[#162332] text-white border-[#162332]"
                                      : "bg-white text-[#111C28] border-[#111C28]/20 hover:border-[#111C28]"
                                  }`}
                                >
                                  <GitCompareArrows size={14} />
                                  <span>
                                    {isCompared ? "Added to compare" : "Compare"}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })()}

                    {/* Alternative Recommendations */}
                    {alternativeMatches.length > 0 && (
                      <div className="space-y-4">
                        <h2
                          className="text-[20px] font-bold text-[#111C28]"
                          style={{
                            fontFamily:
                              'var(--font-inter-tight), "Inter Tight", sans-serif',
                          }}
                        >
                          Alternative recommendations
                        </h2>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                          {alternativeMatches.map((rec, i) => {
                            const p = rec.product;
                            const staticProd = getProductBySlug(p.slug);
                            const imgSrc = resolveRecommendationImage(
                              p,
                              staticProd
                            );
                            const activeVariant =
                              p.variants.find(
                                (v) => v.id === selectedVariantBySlug[p.slug]
                              ) ?? resolveDefaultVariant(rec);
                            const priceInr = Math.round(
                              (activeVariant?.pricePaise ?? p.pricePaise) / 100
                            );
                            const compareInr =
                              p.compareAtPricePaise &&
                              p.compareAtPricePaise >
                                (activeVariant?.pricePaise ?? p.pricePaise)
                                ? (p.compareAtPricePaise / 100)
                                : null;
                            const isAvailable =
                              p.inStock &&
                              p.totalAvailable > 0 &&
                              (activeVariant ? activeVariant.inStock : true);
                            const isWishlisted = wishlistSlugs.includes(p.slug);
                            const isCompared = isSlugCompared(p.slug);
                            const isAdded = addedSlug === p.slug;

                            return (
                              <article
                                key={p.slug}
                                className="rounded-2xl border border-[#111C28]/12 bg-white overflow-hidden flex flex-col justify-between"
                              >
                                <div>
                                  <div className="relative h-[272px] sm:h-[304px] bg-[#F2F4F7] border-b border-[#111C28]/8 p-2.5 sm:p-3 flex items-center justify-center">
                                    <span className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-full bg-white border border-[#111C28]/12 text-[11px] font-semibold text-[#111C28]">
                                      Option {i + 2} · {rec.matchLabel} (
                                      {rec.matchScore}%)
                                    </span>

                                    <button
                                      type="button"
                                      onClick={() => toggleWishlist(p.slug)}
                                      aria-label={
                                        isWishlisted
                                          ? `Remove ${p.name} from wishlist`
                                          : `Save ${p.name} to wishlist`
                                      }
                                      aria-pressed={isWishlisted}
                                      className={`absolute top-3 right-3 z-10 w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                                        isWishlisted
                                          ? "bg-[#111C28] text-white border-[#111C28]"
                                          : "bg-white text-[#111C28] border-[#111C28]/15 hover:border-[#111C28]"
                                      }`}
                                    >
                                      <Heart
                                        size={14}
                                        fill={
                                          isWishlisted ? "currentColor" : "none"
                                        }
                                      />
                                    </button>

                                    <TransitionLink
                                      href={`/products/${p.slug}`}
                                      className="relative w-full h-full py-1 flex items-center justify-center"
                                    >
                                      {imgSrc ? (
                                        <Image
                                          src={imgSrc}
                                          unoptimized={/^https?:\/\//i.test(imgSrc)}
                                          alt={`${p.brand} ${p.name}`}
                                          fill
                                          sizes="(max-width: 768px) 84vw, 340px"
                                          style={buildTransformStyle(p.devImageTransform)}
                                          className="object-contain object-center"
                                        />
                                      ) : staticProd ? (
                                        <AccessoryArtwork
                                          product={staticProd}
                                          className="max-h-full max-w-full"
                                        />
                                      ) : null}
                                    </TransitionLink>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        setQuickViewProduct(
                                          staticProd ?? mapFilterableToQuickViewProduct(p)
                                        )
                                      }
                                      className="absolute bottom-3 right-3 z-10 h-7 px-2.5 rounded-full border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[11px] font-semibold text-[#111C28] inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Eye size={12} />
                                      <span>Quick view</span>
                                    </button>
                                  </div>

                                  <div className="p-5 space-y-3.5">
                                    <div className="flex items-center justify-between gap-2 text-[11.5px]">
                                      <span className="text-[#475569] font-medium">
                                        {p.brand} · {p.series}
                                      </span>
                                      <span
                                        className={
                                          isAvailable
                                            ? "text-emerald-700 font-medium"
                                            : "text-[#64748B]"
                                        }
                                      >
                                        {isAvailable
                                          ? "In stock"
                                          : "Out of stock"}
                                      </span>
                                    </div>

                                    <div>
                                      <h3 className="text-[18px] font-bold text-[#111C28]">
                                        <TransitionLink
                                          href={`/products/${p.slug}`}
                                          className="hover:underline underline-offset-4"
                                        >
                                          {p.name}
                                        </TransitionLink>
                                      </h3>
                                      <div className="flex items-baseline gap-2 mt-1">
                                        <span className="text-[19px] font-bold text-[#111C28] tabular-nums">
                                          {formatINR(priceInr)}
                                        </span>
                                        {compareInr && (
                                          <span className="text-[12.5px] text-[#64748B] line-through tabular-nums">
                                            {formatINR(compareInr)}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap gap-1.5">
                                      {[
                                        p.specs.weight,
                                        p.specs.balance
                                          ? formatSpecChip(p.specs.balance)
                                          : "",
                                        p.specs.flex
                                          ? formatSpecChip(p.specs.flex)
                                          : "",
                                      ]
                                        .filter(Boolean)
                                        .map((chip) => (
                                          <span
                                            key={chip}
                                            className="px-2.5 py-0.5 rounded-md bg-[#F7F8FA] border border-[#111C28]/10 text-[11.5px] font-medium text-[#111C28]"
                                          >
                                            {chip}
                                          </span>
                                        ))}
                                    </div>

                                    {rec.reasons.length > 0 && (
                                      <ul className="space-y-1 text-[12.5px] text-[#475569]">
                                        {rec.reasons.slice(0, 2).map((r) => (
                                          <li
                                            key={r}
                                            className="flex items-start gap-1.5"
                                          >
                                            <Check
                                              size={13}
                                              className="text-emerald-700 shrink-0 mt-0.5"
                                            />
                                            <span>{r}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    )}

                                    {rec.comparisonTradeoff && (
                                      <p className="text-[12px] text-[#334155] bg-[#F7F8FA] border border-[#111C28]/10 rounded-lg px-2.5 py-1.5">
                                        {rec.comparisonTradeoff}
                                      </p>
                                    )}

                                    {rec.tradeoffNote && (
                                      <p className="text-[11.5px] text-amber-800">
                                        Note: {rec.tradeoffNote}
                                      </p>
                                    )}

                                    <details className="group pt-0.5">
                                      <summary className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#64748B] hover:text-[#111C28] cursor-pointer list-none select-none">
                                        <ChevronDown
                                          size={12}
                                          className="transition-transform group-open:rotate-180"
                                        />
                                        <span>Score breakdown</span>
                                      </summary>
                                      <p className="mt-1 text-[11.5px] text-[#64748B] pl-3.5">
                                        {rec.earnedPoints} / {rec.maxPoints}{" "}
                                        criteria points ({rec.matchScore}% fit).
                                      </p>
                                    </details>
                                  </div>
                                </div>

                                <div className="p-5 pt-0 space-y-2.5">
                                  {p.variants.length > 1 && (
                                    <select
                                      aria-label={`Select variant for ${p.name}`}
                                      value={activeVariant?.id ?? ""}
                                      onChange={(e) =>
                                        setSelectedVariantBySlug((prev) => ({
                                          ...prev,
                                          [p.slug]: e.target.value,
                                        }))
                                      }
                                      className="w-full h-9 rounded-lg border border-[#111C28]/16 bg-[#F7F8FA] px-3 text-[12px] font-medium text-[#111C28] focus:outline-none focus:border-[#162332] cursor-pointer"
                                    >
                                      {p.variants.map((v) => (
                                        <option
                                          key={v.id}
                                          value={v.id}
                                          disabled={!v.inStock}
                                        >
                                          {v.title}
                                          {!v.inStock ? " (Out of stock)" : ""}
                                        </option>
                                      ))}
                                    </select>
                                  )}

                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      disabled={!isAvailable}
                                      onClick={() =>
                                        handleAddRecommendedToBag(rec)
                                      }
                                      className={`flex-1 min-h-[42px] px-4 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                                        isAdded
                                          ? "bg-emerald-700 text-white"
                                          : "bg-[#162332] hover:bg-[#111C28] text-white"
                                      }`}
                                    >
                                      {isAdded ? (
                                        <>
                                          <Check size={14} />
                                          <span>Added</span>
                                        </>
                                      ) : (
                                        <>
                                          <ShoppingBag size={14} />
                                          <span>
                                            {isAvailable
                                              ? "Add to bag"
                                              : "Out of stock"}
                                          </span>
                                        </>
                                      )}
                                    </button>

                                    <TransitionLink
                                      href={`/products/${p.slug}`}
                                      className="min-h-[42px] px-4 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[13px] font-semibold text-[#111C28] inline-flex items-center"
                                    >
                                      View details
                                    </TransitionLink>

                                    <button
                                      type="button"
                                      aria-pressed={isCompared}
                                      onClick={() => toggleCompare(p.slug)}
                                      aria-label={
                                        isCompared
                                          ? `Remove ${p.name} from compare`
                                          : `Compare ${p.name}`
                                      }
                                      className={`min-h-[42px] px-3.5 rounded-xl border text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                                        isCompared
                                          ? "bg-[#162332] text-white border-[#162332]"
                                          : "bg-white text-[#111C28] border-[#111C28]/20 hover:border-[#111C28]"
                                      }`}
                                    >
                                      <GitCompareArrows size={14} />
                                      <span>
                                        {isCompared ? "Added" : "Compare"}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Honest Empty-Budget State */
                  <div className="rounded-2xl border border-[#111C28]/12 bg-[#F7F8FA] p-8 sm:p-10 text-center max-w-2xl mx-auto space-y-5">
                    <div className="space-y-2">
                      <p className="text-[12.5px] font-semibold text-[#475569]">
                        0 rackets in {budgetLabel}
                      </p>
                      <h2
                        className="text-[22px] sm:text-[26px] font-bold text-[#111C28]"
                        style={{
                          fontFamily:
                            'var(--font-inter-tight), "Inter Tight", sans-serif',
                        }}
                      >
                        No store rackets are currently priced in {budgetLabel}.
                      </h2>
                      <p className="text-[14px] text-[#475569] leading-relaxed">
                        Current FEATHERS rackets start at{" "}
                        {result.lowestPricedInStock
                          ? `${formatINR(
                              result.lowestPricedInStock.priceInr
                            )} (${result.lowestPricedInStock.name})`
                          : "standard store pricing"}
                        . Select an available bracket below to see your top
                        matched rackets.
                      </p>
                    </div>

                    {result.suggestedAvailableBrackets.length > 0 && (
                      <div className="flex flex-wrap justify-center gap-2.5">
                        {result.suggestedAvailableBrackets.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, budget: b.id }))
                            }
                            className="min-h-[42px] px-4 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13px] font-semibold cursor-pointer transition-colors"
                          >
                            {b.label} ({b.count})
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, budget: "any" }))
                          }
                          className="min-h-[42px] px-4 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[13px] font-semibold text-[#111C28] cursor-pointer"
                        >
                          Show all rackets
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      )}

      <QuickViewDrawer
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
