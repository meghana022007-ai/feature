/**
 * Central configuration for FEATHERS BADMINTON.
 * Every duration, easing, distance, layout token, and scroll progress range lives here.
 */

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function assetUrl(path: string): string {
  if (!path) return "";
  if (
    path.startsWith("http://") ||
    path.startsWith("https://") ||
    path.startsWith("data:")
  ) {
    return path;
  }
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (BASE_PATH && normalized.startsWith(`${BASE_PATH}/`)) {
    return normalized;
  }
  return `${BASE_PATH}${normalized}`;
}

export const SITE = {
  name: "FEATHERS",
  fullName: "FEATHERS BADMINTON",
  tagline: "Precision badminton equipment.",
  currency: "INR",
  currencySymbol: "₹",
  freeShippingThreshold: 4999,
} as const;

export const LAYOUT = {
  maxWidthPx: 1400,
  sidePadding: "clamp(18px, 4vw, 56px)",
  columns: 12,
  gutterPx: 24,
  cardRadiusPx: 24,
  buttonRadiusPx: 999,
  sectionPaddingY: "clamp(72px, 8vw, 132px)",
} as const;

export const HERO_CONFIG = {
  id: "hero",
  /** Configurable pin length in viewport height units (450vh = 4.5 * innerHeight) */
  pinLengthVh: 450,
} as const;

export const MOTION = {
  easeCss: "cubic-bezier(0.22, 1, 0.36, 1)",
  easeMotion: [0.22, 1, 0.36, 1] as const,
  gsap: {
    easeOut: "expo.out",
    easeInOut: "power3.inOut",
    railDrop: "back.out(1.4)",
    swayReturn: "elastic.out(1, 0.5)",
  },
  lenis: {
    lerp: 0.08,
  },
  scrollTrigger: {
    scrub: 1.2,
    accessoriesScrub: 1.0,
  },
  durations: {
    micro: 0.3,
    headerToggle: 0.3,
    megaMenu: 0.4,
    underlineDraw: 0.3,
    reveal: 1.0,
    sectionChange: 1.0,
    pageTransitionHalf: 0.35,
    pageTransitionTotal: 0.7,
    preloaderStroke: 0.9,
    preloaderMin: 1.6,
    preloaderWipe: 0.9,
    bentoInvert: 0.35,
    bentoPhotoScale: 0.6,
    railIntroDraw: 0.8,
    railFlip: 0.7,
    railFocusSlide: 0.8,
    railSwayReturn: 0.9,
    railDetailsPanel: 0.5,
    railBgFlip: 0.9,
    railFilterFlip: 0.7,
    editorialOverlay: 0.4,
    quizRecommendation: 0.5,
    bestSellerCrossfade: 0.3,
    courtSvgDraw: 1.4,
    serviceIconDraw: 0.5,
    cartDrawer: 0.5,
  },
  staggers: {
    textLine: 0.08,
    bentoCard: 0.08,
    railItem: 0.07,
    bestSeller: 0.06,
  },
  distances: {
    textRevealYPercent: 110,
    bentoRiseY: 40,
    railDropY: -60,
    railFocusScale: 1.35,
    railNeighbourOffsetVw: 22,
    railNeighbourBlurPx: 6,
    railNeighbourScale: 0.92,
    bestSellerLiftY: -6,
    accessoryHoverLiftY: -8,
    accessoriesTravelVw: 300,
    accessoriesLineSagPx: 24,
  },
  sway: {
    railIdleDeg: 1.2,
    railIdlePeriodSec: 5.0,
    railDragMultiplier: 0.015,
    railDragClampDeg: 6.0,
    accessoriesIdleDeg: 1.5,
    accessoriesHoverDeg: 3.0,
    accessoriesPeriodSec: 4.5,
  },
  cursor: {
    dotSize: 12,
    ringSize: 40,
    activeRingSize: 72,
    lerp: 0.15,
  },
  performance: {
    sampleFrames: 60,
    maxAvgFrameMs: 18,
  },
  anatomy: {
    pinLengthVh: 500,
    ranges: {
      assembled: [0, 0.1],
      separate: [0.1, 0.4],
      carbonShaft: [0.15, 0.3],
      isometricHead: [0.3, 0.45],
      balancedGripHold: [0.45, 0.6],
      reassemble: [0.6, 0.92],
      settle: [0.92, 1.0],
    },
    labelFadeSpan: 0.12,
    cameraScale: [1.0, 1.1] as const,
  },
} as const;

export interface MegaMenuLink {
  label: string;
  href: string;
}

export interface MegaMenuGroup {
  heading: string;
  links: MegaMenuLink[];
}

export type MegaMenuKey = "racquets" | "shoes" | "bags" | "accessories";

export interface MegaMenuConfig {
  key: MegaMenuKey;
  label: string;
  viewAllLabel: string;
  href: string;
  shortcut?: MegaMenuLink;
  groups: MegaMenuGroup[];
  featuredProductSlug: string;
}

export const NAV_ITEMS = [
  { label: "Rackets", href: "/collections/racquets", megaKey: "racquets" as const },
  { label: "Shoes", href: "/collections/shoes", megaKey: "shoes" as const },
  { label: "Bags", href: "/collections/bags", megaKey: "bags" as const },
  { label: "Shuttlecocks", href: "/collections/accessories?group=Shuttles", megaKey: null },
  { label: "Apparel", href: "/collections/apparel", megaKey: null },
  { label: "Accessories", href: "/collections/accessories", megaKey: "accessories" as const },
  { label: "Brands", href: "/brands", megaKey: null },
  { label: "Offers", href: "/offers", megaKey: null },
] as const;

export const MORE_NAV_ITEMS = [
  { label: "Guides", href: "/guides", description: "Equipment buying advice" },
  { label: "Tournaments", href: "/tournaments", description: "Events & draws" },
] as const;

export const MEGA_MENUS: Record<MegaMenuKey, MegaMenuConfig> = {
  racquets: {
    key: "racquets",
    label: "Rackets",
    viewAllLabel: "View All Rackets",
    href: "/collections/racquets",
    shortcut: { label: "Find My Racket", href: "/racket-finder" },
    featuredProductSlug: "astrox-100-zz-kurenai",
    groups: [
      {
        heading: "By Playing Style",
        links: [
          { label: "Power & Smashing", href: "/collections/racquets?style=attacking" },
          { label: "Speed & Flat Play", href: "/collections/racquets?style=speed" },
          { label: "All-Round Control", href: "/collections/racquets?style=balanced" },
          { label: "Head-Heavy Frames", href: "/collections/racquets?balance=Head%20Heavy" },
        ],
      },
      {
        heading: "By Weight",
        links: [
          { label: "5U Lightweight (78g)", href: "/collections/racquets?weight=5U" },
          { label: "4U All-Round (83g)", href: "/collections/racquets?weight=4U" },
          { label: "3U Heavy Power (88g)", href: "/collections/racquets?weight=3U" },
        ],
      },
      {
        heading: "By Playing Level",
        links: [
          { label: "Intermediate", href: "/collections/racquets?level=Intermediate" },
          { label: "Advanced", href: "/collections/racquets?level=Advanced" },
          { label: "Tour Pro", href: "/collections/racquets?level=Pro" },
        ],
      },
      {
        heading: "By Brand & Series",
        links: [
          { label: "Yonex", href: "/collections/racquets?brand=Yonex" },
          { label: "Victor", href: "/collections/racquets?brand=Victor" },
          { label: "Li-Ning", href: "/collections/racquets?brand=Li-Ning" },
          { label: "Hundred", href: "/collections/racquets?brand=Hundred" },
          { label: "Apacs", href: "/collections/racquets?brand=Apacs" },
          { label: "Astrox Series", href: "/collections/racquets?series=Astrox" },
          { label: "Nanoflare Series", href: "/collections/racquets?series=Nanoflare" },
          { label: "Arcsaber Series", href: "/collections/racquets?series=Arcsaber" },
        ],
      },
    ],
  },
  shoes: {
    key: "shoes",
    label: "Court Shoes",
    viewAllLabel: "View All Court Shoes",
    href: "/collections/shoes",
    featuredProductSlug: "power-cushion-aerus-z-ice",
    groups: [
      {
        heading: "By Series",
        links: [
          { label: "Power Cushion 65Z", href: "/collections/shoes?series=65Z" },
          { label: "Power Cushion Aerus", href: "/collections/shoes?series=Aerus" },
          { label: "Power Cushion Eclipsion", href: "/collections/shoes?series=Eclipsion" },
          { label: "Power Cushion Comfort", href: "/collections/shoes?series=Comfort" },
          { label: "BOA Dial Series", href: "/collections/shoes?series=88%20Dial,Infinity" },
        ],
      },
      {
        heading: "By Court Profile",
        links: [
          { label: "Featherweight Speed", href: "/collections/shoes?style=speed" },
          { label: "All-Round Stability", href: "/collections/shoes?style=balanced" },
          { label: "Maximum Cushion", href: "/collections/shoes?style=cushion" },
        ],
      },
      {
        heading: "By Playing Level",
        links: [
          { label: "Intermediate & Club", href: "/collections/shoes?level=Intermediate" },
          { label: "Advanced", href: "/collections/shoes?level=Advanced" },
          { label: "Tour Pro", href: "/collections/shoes?level=Pro" },
        ],
      },
      {
        heading: "By Brand",
        links: [
          { label: "Yonex Footwear", href: "/collections/shoes?brand=Yonex" },
        ],
      },
    ],
  },
  bags: {
    key: "bags",
    label: "Kit Bags",
    viewAllLabel: "View All Kit Bags",
    href: "/collections/bags",
    featuredProductSlug: "pro-racquet-bag-92429-obsidian",
    groups: [
      {
        heading: "By Capacity",
        links: [
          { label: "9-Racket Pro Bags", href: "/collections/bags?capacity=9" },
          { label: "6-Racket Tour Bags", href: "/collections/bags?capacity=6" },
          { label: "4-Racket Team Duffel", href: "/collections/bags?capacity=4" },
        ],
      },
      {
        heading: "By Product Type",
        links: [
          { label: "Tournament Rectangular", href: "/collections/bags?series=Tournament" },
          { label: "Pro 9-Racket Series", href: "/collections/bags?series=Pro%209pcs" },
          { label: "Team Duffels", href: "/collections/bags?series=Duffel" },
        ],
      },
      {
        heading: "By Features & Finish",
        links: [
          { label: "Thermo Guard Lining", href: "/collections/bags?feature=thermo" },
          { label: "Dedicated Shoe Tunnel", href: "/collections/bags?feature=shoe-pocket" },
          { label: "Hard-Shell Molded", href: "/collections/bags?finish=molded" },
          { label: "Structured Tour Canvas", href: "/collections/bags?finish=canvas" },
        ],
      },
      {
        heading: "By Level & Brand",
        links: [
          { label: "Intermediate & Club", href: "/collections/bags?level=Intermediate" },
          { label: "Advanced & Tour Pro", href: "/collections/bags?level=Pro" },
          { label: "Yonex Kit Bags", href: "/collections/bags?brand=Yonex" },
        ],
      },
    ],
  },
  accessories: {
    key: "accessories",
    label: "Accessories",
    viewAllLabel: "View All Accessories",
    href: "/collections/accessories",
    featuredProductSlug: "super-grap-ac102ex",
    groups: [
      {
        heading: "By Product Type",
        links: [
          { label: "Feather Shuttlecocks", href: "/collections/accessories?group=Shuttles" },
          { label: "Overgrips & Grip Rolls", href: "/collections/accessories?group=Grips" },
          { label: "Badminton Strings", href: "/collections/accessories?group=Strings" },
          { label: "Wristbands & Towels", href: "/collections/accessories?group=Bands" },
          { label: "Court Bottles", href: "/collections/accessories?group=Bottles" },
        ],
      },
      {
        heading: "By Playing Level",
        links: [
          { label: "Intermediate & Club", href: "/collections/accessories?level=Intermediate" },
          { label: "Advanced", href: "/collections/accessories?level=Advanced" },
          { label: "Tour Pro", href: "/collections/accessories?level=Pro" },
        ],
      },
      {
        heading: "By Brand & Guides",
        links: [
          { label: "Yonex Accessories", href: "/collections/accessories?brand=Yonex" },
          { label: "String Tension Guide", href: "/guides/badminton-racket-string-tension-guide" },
        ],
      },
    ],
  },
};
