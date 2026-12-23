import { formatINR } from "@/data/products";
import {
  extractRacquetWeightClasses,
  FilterableProduct,
} from "@/lib/collectionFilter";

export type PlayingLevelAnswer =
  | "Beginner"
  | "Intermediate"
  | "Advanced"
  | "Competitive"
  | "Professional";

export type PlayingFormatAnswer = "Singles" | "Doubles" | "Both";

export type PlayingStyleAnswer =
  | "Attacking"
  | "Defensive"
  | "Control-oriented"
  | "All-round";

export type WeightAnswer = "3U" | "4U" | "5U" | "No preference";

export type BalanceAnswer =
  | "Head Heavy"
  | "Even Balance"
  | "Head Light"
  | "No preference"
  | "Not Sure";

export type FlexAnswer =
  | "Flexible"
  | "Medium"
  | "Stiff"
  | "No preference"
  | "Not Sure";

export type BudgetId =
  | "under_10000"
  | "10000_15000"
  | "15000_17500"
  | "above_17500"
  | "any"
  | "under_3000"
  | "3000_6000"
  | "6000_10000"
  | "above_10000"
  | "above_15000";

export interface FinderAnswers {
  level?: PlayingLevelAnswer;
  format?: PlayingFormatAnswer;
  style?: PlayingStyleAnswer;
  weight?: WeightAnswer;
  balance?: BalanceAnswer;
  flex?: FlexAnswer;
  budget?: BudgetId;
}

export interface BudgetBracket {
  id: BudgetId;
  label: string;
  hint: string;
  min?: number;
  max?: number;
  primary?: boolean;
}

export const BUDGET_BRACKETS: BudgetBracket[] = [
  {
    id: "under_3000",
    label: "Under ₹3,000",
    hint: "Entry and value rackets priced below ₹3,000",
    max: 2999.99,
    primary: true,
  },
  {
    id: "3000_6000",
    label: "₹3,000 – ₹6,000",
    hint: "Club and improving-player frames for regular play",
    min: 3000,
    max: 6000,
    primary: true,
  },
  {
    id: "6000_10000",
    label: "₹6,000 – ₹10,000",
    hint: "Intermediate to advanced performance rackets",
    min: 6000.01,
    max: 10000,
    primary: true,
  },
  {
    id: "above_10000",
    label: "Above ₹10,000",
    hint: "Tour and flagship tournament frames",
    min: 10000.01,
    primary: true,
  },
  {
    id: "any",
    label: "Any budget",
    hint: "Show the best overall matches across all prices",
    primary: true,
  },
  // Legacy bracket IDs preserved for external compatibility
  {
    id: "under_10000",
    label: "Under ₹10,000",
    hint: "Entry and club frames priced below ₹10,000",
    max: 9999.99,
    primary: false,
  },
  {
    id: "10000_15000",
    label: "₹10,000 – ₹15,000",
    hint: "Intermediate and all-round performance rackets",
    min: 10000,
    max: 15000,
    primary: false,
  },
  {
    id: "15000_17500",
    label: "₹15,000 – ₹17,500",
    hint: "Advanced and pro-spec frames for fast play",
    min: 15000.01,
    max: 17500,
    primary: false,
  },
  {
    id: "above_17500",
    label: "Above ₹17,500",
    hint: "Tournament flagship frames for peak output",
    min: 17500.01,
    primary: false,
  },
  {
    id: "above_15000",
    label: "Above ₹15,000",
    hint: "Tour frames above ₹15,000",
    min: 15000.01,
    primary: false,
  },
];

export const PRIMARY_BUDGET_BRACKETS: BudgetBracket[] = BUDGET_BRACKETS.filter(
  (b) => b.primary
);

export interface FinderQuestionOption<T extends string = string> {
  value: T;
  label: string;
  hint: string;
}

export const FINDER_OPTIONS = {
  level: [
    {
      value: "Beginner" as PlayingLevelAnswer,
      label: "Beginner",
      hint: "Building clean clears, serves and foundational footwork.",
    },
    {
      value: "Intermediate" as PlayingLevelAnswer,
      label: "Intermediate",
      hint: "Regular club play with consistent drops, lifts and net rallies.",
    },
    {
      value: "Advanced" as PlayingLevelAnswer,
      label: "Advanced",
      hint: "High rally pace, strong wrist snap and tactical shot placement.",
    },
    {
      value: "Competitive" as PlayingLevelAnswer,
      label: "Competitive",
      hint: "Tournament speed demanding direct power transfer and precision.",
    },
  ],
  format: [
    {
      value: "Singles" as PlayingFormatAnswer,
      label: "Singles",
      hint: "Full-court coverage, deep clears, tight net shots and rear-court attack.",
    },
    {
      value: "Doubles" as PlayingFormatAnswer,
      label: "Doubles",
      hint: "Fast flat drives, quick defence and rapid front-court interceptions.",
    },
    {
      value: "Both" as PlayingFormatAnswer,
      label: "Both",
      hint: "Balanced manoeuvrability and power across singles and doubles play.",
    },
  ],
  style: [
    {
      value: "Attacking" as PlayingStyleAnswer,
      label: "Attacking",
      hint: "Steep rear-court smashes and sustained finishing pressure.",
    },
    {
      value: "Defensive" as PlayingStyleAnswer,
      label: "Defensive",
      hint: "Quick blocks, flat counter-drives and fast racket recovery.",
    },
    {
      value: "Control-oriented" as PlayingStyleAnswer,
      label: "Control-oriented",
      hint: "Crisp placement, tight net play and steady rally construction.",
    },
    {
      value: "All-round" as PlayingStyleAnswer,
      label: "All-round",
      hint: "Smooth transitions between defence, net control and attack.",
    },
  ],
  weight: [
    {
      value: "3U" as WeightAnswer,
      label: "3U (approx. 88g)",
      hint: "Slightly heavier frame for added smash weight and solid stability.",
    },
    {
      value: "4U" as WeightAnswer,
      label: "4U (approx. 83g)",
      hint: "All-court standard balancing swing speed with reliable punch.",
    },
    {
      value: "5U" as WeightAnswer,
      label: "5U (approx. 78g)",
      hint: "Lightest weight class for quick handling and fast reaction speed.",
    },
    {
      value: "No preference" as WeightAnswer,
      label: "No preference",
      hint: "Match the ideal weight class based on your playing style.",
    },
  ],
  balance: [
    {
      value: "Head Heavy" as BalanceAnswer,
      label: "Head-heavy",
      hint: "More mass near the top of the frame for deeper clears and heavier smashes.",
    },
    {
      value: "Even Balance" as BalanceAnswer,
      label: "Even balance",
      hint: "Neutral weight distribution for versatile placement and all-court control.",
    },
    {
      value: "Head Light" as BalanceAnswer,
      label: "Head-light",
      hint: "Quicker swing acceleration for fast defence and flat doubles exchanges.",
    },
    {
      value: "No preference" as BalanceAnswer,
      label: "No preference",
      hint: "Let your experience level and playing style guide balance.",
    },
  ],
  flex: [
    {
      value: "Flexible" as FlexAnswer,
      label: "Flexible",
      hint: "More shaft whip to assist length when generating power.",
    },
    {
      value: "Medium" as FlexAnswer,
      label: "Medium",
      hint: "Balanced feel blending comfortable repulsion with reliable control.",
    },
    {
      value: "Stiff" as FlexAnswer,
      label: "Stiff",
      hint: "Crisper feedback and tighter shot accuracy for faster swing speeds.",
    },
    {
      value: "No preference" as FlexAnswer,
      label: "No preference",
      hint: "Recommend the shaft stiffness matched to your playing level.",
    },
  ],
};

export interface RacketRecommendation {
  product: FilterableProduct;
  earnedPoints: number;
  maxPoints: number;
  matchScore: number;
  matchLabel: "Best match" | "Strong match" | "Good fit";
  reasons: string[];
  recommendedWeightVariant?: string;
  tradeoffNote?: string;
  comparisonTradeoff?: string;
}

export interface RacketFinderResult {
  recommendations: RacketRecommendation[];
  totalBudgetMatches: number;
  inStockBudgetMatches: number;
  outOfStockBudgetMatches: number;
  budgetBracket: BudgetBracket;
  catalogAdvisory?: string;
  lowestPricedInStock?: {
    name: string;
    slug: string;
    priceInr: number;
  };
  suggestedAvailableBrackets: Array<BudgetBracket & { count: number }>;
}

function normalizeLevelValue(
  level: string
): "Beginner" | "Intermediate" | "Advanced" | "Competitive" {
  const l = level.trim().toLowerCase();
  if (l === "pro" || l === "professional" || l === "competitive") {
    return "Competitive";
  }
  if (l === "advanced") return "Advanced";
  if (l === "intermediate") return "Intermediate";
  return "Beginner";
}

function levelIndex(level: PlayingLevelAnswer): number {
  switch (normalizeLevelValue(level)) {
    case "Beginner":
      return 0;
    case "Intermediate":
      return 1;
    case "Advanced":
      return 2;
    case "Competitive":
      return 3;
  }
}

function normalizeBalance(
  balance: string
): "Head Heavy" | "Head Light" | "Even Balance" | null {
  const b = balance.toLowerCase();
  if (b.includes("head heavy") || b.includes("head-heavy")) return "Head Heavy";
  if (b.includes("head light") || b.includes("head-light")) return "Head Light";
  if (b.includes("even")) return "Even Balance";
  return null;
}

function normalizeFlex(
  flex: string
): "Flexible" | "Medium" | "Stiff" | "Extra Stiff" | null {
  const f = flex.toLowerCase();
  if (f.includes("extra stiff") || f.includes("extra-stiff")) {
    return "Extra Stiff";
  }
  if (f.includes("stiff")) return "Stiff";
  if (f.includes("medium")) return "Medium";
  if (f.includes("flex")) return "Flexible";
  return null;
}

function isNeutralPref(val?: string): boolean {
  return !val || val === "No preference" || val === "Not Sure";
}

function getProductWeightVariantMatch(
  product: FilterableProduct,
  targetWeight: string
): { inStockLabel?: string; outOfStockLabel?: string } {
  const re = new RegExp(`\\b${targetWeight}\\b`, "i");
  const inStockMatch = product.variants.find(
    (v) => v.inStock && v.availableOnline > 0 && re.test(v.sizeLabel)
  );
  const outOfStockMatch = product.variants.find((v) => re.test(v.sizeLabel));
  return {
    inStockLabel: inStockMatch?.sizeLabel,
    outOfStockLabel: inStockMatch ? undefined : outOfStockMatch?.sizeLabel,
  };
}

export function isProductPurchasable(product: FilterableProduct): boolean {
  if (!product.inStock || product.totalAvailable <= 0) return false;
  if (product.variants.length === 0) return true;
  return product.variants.some((v) => v.inStock && v.availableOnline > 0);
}

export function resolveEffectiveProductPriceInr(
  product: FilterableProduct
): number {
  const inStockPrices = product.variants
    .filter((v) => v.inStock && v.availableOnline > 0 && v.pricePaise > 0)
    .map((v) => v.pricePaise);
  if (inStockPrices.length > 0) {
    return Math.min(...inStockPrices) / 100;
  }
  return product.pricePaise / 100;
}

export function scoreRacketForAnswers(
  product: FilterableProduct,
  answers: FinderAnswers
): RacketRecommendation {
  const reasons: string[] = [];
  let tradeoffNote: string | undefined;

  let earned = 0;
  let possible = 0;

  const hasRawLevel = Boolean(product.specs.level?.trim());
  const prodLevel = hasRawLevel ? normalizeLevelValue(product.specs.level) : null;
  const prodBalance = normalizeBalance(product.specs.balance || "");
  const prodFlex = normalizeFlex(product.specs.flex || "");
  const prodPlayStyle = (product.specs.playStyle || "").toLowerCase();
  const prodWeights = extractRacquetWeightClasses(product);

  // 1. Playing experience (25 pts) — only scored when product carries verified level data
  if (answers.level && prodLevel) {
    possible += 25;
    const diff = Math.abs(levelIndex(answers.level) - levelIndex(prodLevel));
    if (diff === 0) {
      earned += 25;
      reasons.push(
        `Matched to ${answers.level.toLowerCase()} play (${product.specs.level} specification).`
      );
    } else if (diff === 1) {
      earned += 16;
      reasons.push(
        `Accessible ${product.specs.level}-tier frame suited to progressing ${answers.level.toLowerCase()} players.`
      );
    } else {
      earned += 5;
      tradeoffNote = `Spec'd for ${product.specs.level} players, requiring faster swing speed than typical ${answers.level.toLowerCase()} frames.`;
    }
  }

  // 2. Playing format derived from verified frame balance, play style & weight (15 pts)
  if (answers.format && (prodBalance || prodPlayStyle || prodWeights.length > 0)) {
    possible += 15;
    const specSummary = [product.specs.weight, product.specs.balance]
      .filter(Boolean)
      .join(", ");
    if (answers.format === "Doubles") {
      if (
        prodBalance === "Head Light" ||
        prodPlayStyle === "speed" ||
        prodWeights.includes("5U") ||
        prodWeights.includes("4U")
      ) {
        earned +=
          prodBalance === "Head Light" || prodPlayStyle === "speed" ? 15 : 11;
        reasons.push(
          `Quick handling${specSummary ? ` (${specSummary})` : ""} supports fast doubles drives and net recovery.`
        );
      } else {
        earned += 6;
      }
    } else if (answers.format === "Singles") {
      if (
        prodBalance === "Even Balance" ||
        prodBalance === "Head Heavy" ||
        prodPlayStyle === "attacking" ||
        prodPlayStyle === "balanced"
      ) {
        earned += 15;
        reasons.push(
          `${product.specs.balance || "Frame"} stability helps sustain deep singles clears and rear-court attacks.`
        );
      } else {
        earned += 8;
      }
    } else {
      // Both
      if (prodBalance === "Even Balance" || prodPlayStyle === "balanced") {
        earned += 15;
        reasons.push(
          `Evenly balanced geometry adapts reliably between singles and doubles matches.`
        );
      } else if (prodWeights.includes("4U")) {
        earned += 12;
        reasons.push("4U weight class stays versatile across both formats.");
      } else {
        earned += 8;
      }
    }
  }

  // 3. Playing style (25 pts)
  if (answers.style && (prodPlayStyle || prodBalance || prodFlex)) {
    possible += 25;
    if (answers.style === "Attacking") {
      if (prodPlayStyle.includes("attack") || prodPlayStyle.includes("power") || prodBalance === "Head Heavy") {
        earned += 25;
        reasons.push(
          `${product.specs.balance || "Attacking"} frame adds momentum for steeper smashes.`
        );
      } else if (prodBalance === "Even Balance" || prodPlayStyle.includes("balanced")) {
        earned += 14;
        reasons.push("All-round frame retains solid rear-court punch.");
      } else {
        earned += 6;
      }
    } else if (answers.style === "Defensive") {
      if (prodPlayStyle.includes("speed") || prodPlayStyle.includes("defen") || prodBalance === "Head Light") {
        earned += 25;
        reasons.push(
          `${product.specs.balance || "Head-light"} agility supports quick defensive blocks and counter-drives.`
        );
      } else if (prodBalance === "Even Balance" || prodPlayStyle.includes("balanced")) {
        earned += 15;
        reasons.push("Balanced head weight keeps defensive swing recovery brisk.");
      } else {
        earned += 6;
      }
    } else if (answers.style === "Control-oriented") {
      if (
        prodBalance === "Even Balance" ||
        prodPlayStyle.includes("balanced") ||
        prodPlayStyle.includes("control") ||
        prodFlex === "Stiff"
      ) {
        earned += prodBalance === "Even Balance" ? 25 : 18;
        const ctlParts = [
          product.specs.balance,
          product.specs.flex ? `${product.specs.flex.toLowerCase()} shaft` : "",
        ].filter(Boolean);
        reasons.push(
          `${ctlParts.join(" and ") || "Balanced geometry"} supports crisp placement and net control.`
        );
      } else {
        earned += 9;
      }
    } else {
      // All-round
      if (prodPlayStyle === "balanced" || prodBalance === "Even Balance") {
        earned += 25;
        reasons.push(
          `Balanced control profile fits your all-round game.`
        );
      } else {
        earned += 14;
      }
    }
  }

  // 4. Weight preference (15 pts if specified, respects purchasable variant stock)
  let recommendedWeightVariant: string | undefined;
  if (!isNeutralPref(answers.weight) && answers.weight) {
    possible += 15;
    const { inStockLabel, outOfStockLabel } = getProductWeightVariantMatch(
      product,
      answers.weight
    );
    const hasNoVariantsList = product.variants.length === 0;
    const matchesBaseOnly =
      hasNoVariantsList &&
      prodWeights.some(
        (w) => w.toUpperCase() === answers.weight!.toUpperCase()
      );

    if (inStockLabel || matchesBaseOnly) {
      earned += 15;
      recommendedWeightVariant = inStockLabel ?? answers.weight;
      reasons.push(
        `Available in your preferred ${answers.weight} weight class.`
      );
    } else if (outOfStockLabel) {
      earned += 6;
      if (!tradeoffNote) {
        tradeoffNote = `${answers.weight} (${outOfStockLabel}) is currently out of stock on this model; showing an available weight variant instead.`;
      }
    } else {
      earned += 3;
      if (!tradeoffNote) {
        const stockedLabel =
          prodWeights.length > 0
            ? prodWeights.join(" / ")
            : product.specs.weight || "catalogue specs";
        tradeoffNote = `Stocked in ${stockedLabel} rather than ${answers.weight}.`;
      }
    }
  }

  // 5. Balance preference (15 pts if specified)
  if (!isNeutralPref(answers.balance) && answers.balance) {
    possible += 15;
    if (prodBalance === answers.balance) {
      earned += 15;
      const alreadyMentioned = reasons.some((r) =>
        r.toLowerCase().includes(answers.balance!.toLowerCase())
      );
      if (!alreadyMentioned) {
        reasons.push(
          `Matches your ${answers.balance.toLowerCase()} balance preference.`
        );
      }
    } else if (
      prodBalance === "Even Balance" ||
      answers.balance === "Even Balance"
    ) {
      earned += 7;
    } else {
      earned += 2;
      if (!tradeoffNote && prodBalance) {
        tradeoffNote = `Uses ${prodBalance.toLowerCase()} weighting instead of ${answers.balance.toLowerCase()}.`;
      }
    }
  }

  // 6. Shaft flexibility preference (15 pts if specified)
  if (!isNeutralPref(answers.flex) && answers.flex) {
    possible += 15;
    if (answers.flex === "Stiff") {
      if (prodFlex === "Stiff") {
        earned += 15;
        reasons.push("Stiff shaft delivers crisp response for accuracy.");
      } else if (prodFlex === "Extra Stiff") {
        earned +=
          answers.level === "Competitive" || answers.level === "Professional"
            ? 15
            : 12;
        reasons.push(
          "Extra stiff shaft provides direct tour-level energy transfer."
        );
      } else if (prodFlex === "Medium") {
        earned += 7;
      }
    } else if (answers.flex === "Medium") {
      if (prodFlex === "Medium") {
        earned += 15;
        reasons.push("Medium flex balances easy repulsion with control.");
      } else if (prodFlex === "Stiff" || prodFlex === "Flexible") {
        earned += 7;
      } else {
        earned += 3;
      }
    } else if (answers.flex === "Flexible") {
      if (prodFlex === "Flexible") {
        earned += 15;
        reasons.push("Flexible shaft assists effortless length and clears.");
      } else if (prodFlex === "Medium") {
        earned += 10;
        reasons.push(
          "Medium shaft is our most forgiving flex currently in stock."
        );
      } else {
        earned += 2;
        if (!tradeoffNote && prodFlex) {
          tradeoffNote = `Built with a ${prodFlex.toLowerCase()} shaft rather than a flexible shaft.`;
        }
      }
    }
  }

  const normalizedScore =
    possible > 0
      ? Math.max(0, Math.min(100, Math.round((earned / possible) * 100)))
      : 0;

  const matchLabel: RacketRecommendation["matchLabel"] =
    normalizedScore >= 85
      ? "Best match"
      : normalizedScore >= 65
      ? "Strong match"
      : "Good fit";

  // Keep unique, concise explanations
  const uniqueReasons = Array.from(new Set(reasons)).slice(0, 3);

  return {
    product,
    earnedPoints: earned,
    maxPoints: possible,
    matchScore: normalizedScore,
    matchLabel,
    reasons: uniqueReasons,
    recommendedWeightVariant,
    tradeoffNote,
  };
}

function buildComparisonTradeoff(
  candidate: RacketRecommendation,
  other: RacketRecommendation,
  isBestCard: boolean
): string | undefined {
  const cp = candidate.product;
  const op = other.product;
  const diffs: string[] = [];

  const cPrice = resolveEffectiveProductPriceInr(cp);
  const oPrice = resolveEffectiveProductPriceInr(op);
  const priceDiff = cPrice - oPrice;
  if (Math.abs(priceDiff) >= 100) {
    diffs.push(
      priceDiff > 0
        ? `${formatINR(priceDiff)} higher than ${op.name}`
        : `${formatINR(Math.abs(priceDiff))} lower than ${op.name}`
    );
  }

  if (cp.specs.balance && op.specs.balance && cp.specs.balance !== op.specs.balance) {
    diffs.push(`${cp.specs.balance} balance vs ${op.specs.balance}`);
  }

  if (cp.specs.flex && op.specs.flex && cp.specs.flex !== op.specs.flex) {
    diffs.push(`${cp.specs.flex} shaft vs ${op.specs.flex}`);
  }

  if (cp.specs.weight && op.specs.weight && cp.specs.weight !== op.specs.weight) {
    diffs.push(`${cp.specs.weight} vs ${op.specs.weight}`);
  }

  if (diffs.length === 0) return undefined;
  return isBestCard
    ? `Versus ${op.name} (#2): ${diffs.slice(0, 2).join(" · ")}.`
    : `Versus ${op.name}: ${diffs.slice(0, 2).join(" · ")}.`;
}

export function recommendRackets(
  allRacquets: FilterableProduct[],
  answers: FinderAnswers
): RacketFinderResult {
  const racquets = allRacquets.filter((p) => p.category === "racquets");
  const purchasableRacquets = racquets.filter(isProductPurchasable);

  const budgetBracket =
    BUDGET_BRACKETS.find((b) => b.id === answers.budget) ??
    PRIMARY_BUDGET_BRACKETS[PRIMARY_BUDGET_BRACKETS.length - 1];

  const isInBudget = (p: FilterableProduct) => {
    const priceInr = resolveEffectiveProductPriceInr(p);
    if (typeof budgetBracket.min === "number" && priceInr < budgetBracket.min) {
      return false;
    }
    if (typeof budgetBracket.max === "number" && priceInr > budgetBracket.max) {
      return false;
    }
    return true;
  };

  const inBudgetAll = racquets.filter(isInBudget);
  const purchasableInBudget = purchasableRacquets.filter(isInBudget);
  const outOfStockBudgetMatches = Math.max(
    0,
    inBudgetAll.length - purchasableInBudget.length
  );

  const scored = purchasableInBudget
    .map((p) => scoreRacketForAnswers(p, answers))
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;

      if (b.product.totalAvailable !== a.product.totalAvailable) {
        return b.product.totalAvailable - a.product.totalAvailable;
      }
      return (
        resolveEffectiveProductPriceInr(a.product) -
        resolveEffectiveProductPriceInr(b.product)
      );
    });

  const topThree = scored.slice(0, 3);
  if (topThree.length >= 2) {
    topThree[0] = {
      ...topThree[0],
      comparisonTradeoff: buildComparisonTradeoff(topThree[0], topThree[1], true),
    };
    for (let idx = 1; idx < topThree.length; idx += 1) {
      topThree[idx] = {
        ...topThree[idx],
        comparisonTradeoff: buildComparisonTradeoff(
          topThree[idx],
          topThree[0],
          false
        ),
      };
    }
  }

  // Honest catalog coverage advisories when customer preferences go beyond stocked tiers
  const advisories: string[] = [];
  if (
    answers.level === "Beginner" &&
    purchasableRacquets.length > 0 &&
    !purchasableRacquets.some(
      (r) =>
        Boolean(r.specs.level?.trim()) &&
        normalizeLevelValue(r.specs.level) === "Beginner"
    )
  ) {
    advisories.push(
      "Our current store catalogue stocks Intermediate to Competitive frames starting at " +
        formatINR(
          Math.min(
            ...purchasableRacquets.map((r) => resolveEffectiveProductPriceInr(r))
          )
        ) +
        "; Intermediate models with forgiving Medium flex are prioritized when in stock."
    );
  }
  if (
    answers.flex === "Flexible" &&
    purchasableRacquets.length > 0 &&
    !purchasableRacquets.some((r) => normalizeFlex(r.specs.flex) === "Flexible")
  ) {
    advisories.push(
      "No Flexible-shaft models are currently stocked; Medium-flex rackets are highlighted as the closest approachable option."
    );
  }
  if (inBudgetAll.length > 0 && purchasableInBudget.length === 0) {
    advisories.push(
      `All ${inBudgetAll.length} ${
        inBudgetAll.length === 1 ? "racket" : "rackets"
      } in ${budgetBracket.label} ${
        inBudgetAll.length === 1 ? "is" : "are"
      } currently out of stock.`
    );
  }

  const inStockRacquets = [...purchasableRacquets].sort(
    (a, b) =>
      resolveEffectiveProductPriceInr(a) - resolveEffectiveProductPriceInr(b)
  );

  const lowestPricedInStock = inStockRacquets[0]
    ? {
        name: inStockRacquets[0].name,
        slug: inStockRacquets[0].slug,
        priceInr: resolveEffectiveProductPriceInr(inStockRacquets[0]),
      }
    : undefined;

  const suggestedAvailableBrackets = PRIMARY_BUDGET_BRACKETS.filter(
    (b) => b.id !== "any"
  )
    .map((bracket) => {
      const count = purchasableRacquets.filter((p) => {
        const priceInr = resolveEffectiveProductPriceInr(p);
        if (typeof bracket.min === "number" && priceInr < bracket.min) {
          return false;
        }
        if (typeof bracket.max === "number" && priceInr > bracket.max) {
          return false;
        }
        return true;
      }).length;
      return { ...bracket, count };
    })
    .filter((b) => b.count > 0);

  return {
    recommendations: topThree,
    totalBudgetMatches: purchasableInBudget.length,
    inStockBudgetMatches: purchasableInBudget.length,
    outOfStockBudgetMatches,
    budgetBracket,
    catalogAdvisory:
      advisories.length > 0 ? advisories.join(" ") : undefined,
    lowestPricedInStock,
    suggestedAvailableBrackets,
  };
}
