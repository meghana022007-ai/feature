import { assetUrl } from "@/config/site";

export type ProductCategory =
  | "racquets"
  | "shoes"
  | "bags"
  | "apparel"
  | "accessories";

export interface ProductColour {
  name: string;
  hex: string;
  front?: string;
  back?: string;
}

export interface ProductSize {
  label: string;
  inStock: boolean;
}

export interface VariantTensionBound {
  minLbs: number;
  maxLbs: number;
}

export interface ProductSpecs {
  weight: string;
  balance: string;
  flex: string;
  level: "Beginner" | "Intermediate" | "Advanced" | "Pro" | "";
  playStyle?: "Attacking" | "Speed" | "Balanced";
  accessoryGroup?: "Shuttles" | "Grips" | "Strings" | "Bands" | "Bottles";
  minTensionLbs?: number;
  maxTensionLbs?: number;
  recommendedTension?: string;
  factoryStringing?: "unstrung" | "strung";
  variantTensionLimits?: Record<string, VariantTensionBound>;
  material?: string;
  frameMaterial?: string;
  shaftMaterial?: string;
  cushioning?: string;
  stability?: string;
  fit?: string;
  outsole?: string;
  upperMaterial?: string;
  dimensions?: string;
  compartments?: string;
  shoeCompartment?: string;
  thermalProtection?: string;
  intendedUsage?: string;
  featherType?: string;
  corkType?: string;
  speed?: string;
  gauge?: string;
  length?: string;
  taxConfirmed?: boolean;
}

export interface Product {
  slug: string;
  name: string;
  brand: string;
  series: string;
  category: ProductCategory;
  description?: string;
  price: number;
  compareAtPrice?: number;
  front: string;
  back: string;
  gallery: string[];
  colours: ProductColour[];
  sizes: ProductSize[];
  specs: ProductSpecs;
  /** Which page background contrasts the product best during rail focus */
  theme: "light" | "dark";
  badges: string[];
  inStock: boolean;
}

type RawSeedProduct = Omit<Product, "description">;

const RAW_PRODUCTS: RawSeedProduct[] = [
  // RACQUETS (5 real photos from WhatsApp zip)
  {
    slug: "astrox-100-zz-kurenai",
    name: "Astrox 100 ZZ Kurenai",
    brand: "Yonex",
    series: "Astrox",
    category: "racquets",
    price: 18990,
    compareAtPrice: 21500,
    front: "/images/runway-racket-navy.png",
    back: "/images/runway-racket-navy.png",
    gallery: ["/images/runway-racket-navy.png"],
    colours: [
      {
        name: "Kurenai Crimson",
        hex: "#8B1E2B",
        front: "/images/runway-racket-navy.png",
        back: "/images/runway-racket-navy.png",
      },
      {
        name: "Dark Navy",
        hex: "#1C2B45",
        front: "/images/find-your-gear-racquet.png",
        back: "/images/find-your-gear-racquet.png",
      },
    ],
    sizes: [
      { label: "4U / G5", inStock: true },
      { label: "3U / G5", inStock: true },
      { label: "4U / G6", inStock: false },
    ],
    specs: {
      weight: "4U (83g)",
      balance: "Head Heavy",
      flex: "Extra Stiff",
      level: "Pro",
      playStyle: "Attacking",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "4U": { minLbs: 20, maxLbs: 28 },
        "3U": { minLbs: 21, maxLbs: 29 },
      },
    },
    theme: "light",
    badges: ["Flagship", "Pro Tour"],
    inStock: true,
  },
  {
    slug: "astrox-88d-pro-silver",
    name: "Astrox 88D Pro Tour",
    brand: "Yonex",
    series: "Astrox",
    category: "racquets",
    price: 17490,
    compareAtPrice: 19900,
    front: "/images/find-your-gear-racquet.png",
    back: "/images/find-your-gear-racquet.png",
    gallery: ["/images/find-your-gear-racquet.png"],
    colours: [
      { name: "Silver Mist", hex: "#D9DCDF" },
      { name: "Obsidian Black", hex: "#141414" },
    ],
    sizes: [
      { label: "4U / G5", inStock: true },
      { label: "3U / G5", inStock: true },
    ],
    specs: {
      weight: "4U (83g)",
      balance: "Head Heavy",
      flex: "Stiff",
      level: "Pro",
      playStyle: "Attacking",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "4U": { minLbs: 20, maxLbs: 28 },
        "3U": { minLbs: 21, maxLbs: 29 },
      },
    },
    theme: "dark",
    badges: ["Doubles Rear"],
    inStock: true,
  },
  {
    slug: "arcsaber-11-pro-emerald",
    name: "Arcsaber 11 Pro",
    brand: "Yonex",
    series: "Arcsaber",
    category: "racquets",
    price: 16990,
    front: "/products/arcsaber-11-pro-emerald/front.png",
    back: "/products/arcsaber-11-pro-emerald/back.png",
    gallery: ["/products/arcsaber-11-pro-emerald/front.png"],
    colours: [{ name: "Grayish Pearl / Emerald", hex: "#1B6B46" }],
    sizes: [
      { label: "4U / G5", inStock: true },
      { label: "3U / G5", inStock: true },
    ],
    specs: {
      weight: "4U (83g)",
      balance: "Even Balance",
      flex: "Stiff",
      level: "Pro",
      playStyle: "Balanced",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "4U": { minLbs: 19, maxLbs: 27 },
        "3U": { minLbs: 20, maxLbs: 28 },
      },
    },
    theme: "light",
    badges: ["Control Master"],
    inStock: true,
  },
  {
    slug: "nanoflare-1000-z-volt",
    name: "Nanoflare 1000 Z",
    brand: "Yonex",
    series: "Nanoflare",
    category: "racquets",
    price: 18490,
    compareAtPrice: 20800,
    front: "/images/runway-racket-volt.png",
    back: "/images/runway-racket-volt.png",
    gallery: ["/images/runway-racket-volt.png"],
    colours: [{ name: "Lightning Yellow", hex: "#D8D63C" }],
    sizes: [
      { label: "4U / G5", inStock: true },
      { label: "3U / G5", inStock: false },
    ],
    specs: {
      weight: "4U (83g)",
      balance: "Head Light",
      flex: "Extra Stiff",
      level: "Pro",
      playStyle: "Speed",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "4U": { minLbs: 20, maxLbs: 28 },
        "3U": { minLbs: 21, maxLbs: 29 },
      },
    },
    theme: "dark",
    badges: ["Fastest Swing"],
    inStock: true,
  },
  {
    slug: "duora-z-strike-pearl",
    name: "Duora Z-Strike",
    brand: "Yonex",
    series: "Duora",
    category: "racquets",
    price: 15990,
    front: "/images/runway-racket-white.png",
    back: "/images/runway-racket-white.png",
    gallery: ["/images/runway-racket-white.png"],
    colours: [{ name: "Black / White / Red", hex: "#D62828" }],
    sizes: [
      { label: "3U / G5", inStock: true },
      { label: "4U / G5", inStock: true },
    ],
    specs: {
      weight: "3U (88g)",
      balance: "Even Balance",
      flex: "Extra Stiff",
      level: "Advanced",
      playStyle: "Balanced",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "3U": { minLbs: 20, maxLbs: 28 },
      },
    },
    theme: "dark",
    badges: ["Dual Frame"],
    inStock: true,
  },
  {
    slug: "astrox-99-pro-cherry",
    name: "Astrox 99 Pro Cherry",
    brand: "Yonex",
    series: "Astrox",
    category: "racquets",
    price: 18290,
    front: "/images/runway-racket-crimson.png",
    back: "/images/runway-racket-crimson.png",
    gallery: ["/images/runway-racket-crimson.png"],
    colours: [{ name: "Cherry Sunburst", hex: "#9E2A2B" }],
    sizes: [
      { label: "4U / G5", inStock: true },
      { label: "3U / G5", inStock: true },
    ],
    specs: {
      weight: "4U (83g)",
      balance: "Head Heavy",
      flex: "Stiff",
      level: "Pro",
      playStyle: "Attacking",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "4U": { minLbs: 20, maxLbs: 28 },
        "3U": { minLbs: 21, maxLbs: 29 },
      },
    },
    theme: "dark",
    badges: ["Power Smash"],
    inStock: true,
  },
  {
    slug: "nanoflare-800-pro",
    name: "Nanoflare 800 Pro",
    brand: "Yonex",
    series: "Nanoflare",
    category: "racquets",
    price: 17290,
    front: "/products/nanoflare-800-pro/front.png",
    back: "/products/nanoflare-800-pro/back.png",
    gallery: ["/products/nanoflare-800-pro/front.png"],
    colours: [{ name: "Deep Green / Volt", hex: "#2A4D3E" }],
    sizes: [
      { label: "4U / G5", inStock: true },
      { label: "3U / G5", inStock: true },
    ],
    specs: {
      weight: "4U (83g)",
      balance: "Head Light",
      flex: "Stiff",
      level: "Pro",
      playStyle: "Speed",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "4U": { minLbs: 20, maxLbs: 28 },
        "3U": { minLbs: 21, maxLbs: 29 },
      },
    },
    theme: "light",
    badges: ["Flat Drive"],
    inStock: true,
  },
  {
    slug: "arcsaber-7-pro-tour",
    name: "Arcsaber 7 Pro",
    brand: "Yonex",
    series: "Arcsaber",
    category: "racquets",
    price: 14990,
    front: "/products/arcsaber-7-pro-tour/front.png",
    back: "/products/arcsaber-7-pro-tour/back.png",
    gallery: ["/products/arcsaber-7-pro-tour/front.png"],
    colours: [{ name: "Gray / Yellow", hex: "#B5A642" }],
    sizes: [
      { label: "4U / G5", inStock: true },
      { label: "4U / G6", inStock: false },
    ],
    specs: {
      weight: "4U (83g)",
      balance: "Even Balance",
      flex: "Medium",
      level: "Intermediate",
      playStyle: "Balanced",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "4U": { minLbs: 19, maxLbs: 27 },
      },
    },
    theme: "dark",
    badges: ["All-Court"],
    inStock: true,
  },
  {
    slug: "astrox-77-pro-blaze",
    name: "Astrox 77 Pro",
    brand: "Yonex",
    series: "Astrox",
    category: "racquets",
    price: 15490,
    front: "/products/astrox-77-pro-blaze/front.png",
    back: "/products/astrox-77-pro-blaze/back.png",
    gallery: ["/products/astrox-77-pro-blaze/front.png"],
    colours: [{ name: "High Orange / Silver", hex: "#D95D39" }],
    sizes: [
      { label: "4U / G5", inStock: true },
      { label: "3U / G5", inStock: true },
    ],
    specs: {
      weight: "4U (83g)",
      balance: "Head Heavy",
      flex: "Medium",
      level: "Advanced",
      playStyle: "Attacking",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "3U": { minLbs: 21, maxLbs: 29 },
      },
    },
    theme: "dark",
    badges: ["Tour Favorite"],
    inStock: true,
  },
  {
    slug: "nanoflare-700-pro-cyan",
    name: "Nanoflare 700 Pro",
    brand: "Yonex",
    series: "Nanoflare",
    category: "racquets",
    price: 14790,
    front: "/products/nanoflare-700-pro-cyan/front.png",
    back: "/products/nanoflare-700-pro-cyan/back.png",
    gallery: ["/products/nanoflare-700-pro-cyan/front.png"],
    colours: [{ name: "Midnight Purple / Silver", hex: "#3D315B" }],
    sizes: [
      { label: "4U / G5", inStock: true },
      { label: "5U / G5", inStock: true },
    ],
    specs: {
      weight: "5U (78g)",
      balance: "Head Light",
      flex: "Medium",
      level: "Intermediate",
      playStyle: "Speed",
      factoryStringing: "unstrung",
      variantTensionLimits: {
        "4U": { minLbs: 20, maxLbs: 28 },
        "5U": { minLbs: 19, maxLbs: 27 },
      },
    },
    theme: "light",
    badges: ["Whip Speed"],
    inStock: true,
  },

  // SHOES (5 real photos from WhatsApp zip)
  {
    slug: "power-cushion-65z3-sand",
    name: "Power Cushion 65Z3",
    brand: "Yonex",
    series: "65Z",
    category: "shoes",
    price: 11490,
    compareAtPrice: 12990,
    front: "/products/power-cushion-65z3-sand/front.png",
    back: "/products/power-cushion-65z3-sand/back.png",
    gallery: ["/products/power-cushion-65z3-sand/front.png"],
    colours: [
      {
        name: "Sand / Volt",
        hex: "#D5C5AE",
        front: "/products/power-cushion-65z3-sand/front.png",
        back: "/products/power-cushion-65z3-sand/back.png",
      },
      {
        name: "White / Teal",
        hex: "#0D8A8A",
        front: "/products/power-cushion-comfort-z-teal/front.png",
        back: "/products/power-cushion-comfort-z-teal/back.png",
      },
    ],
    sizes: [
      { label: "UK 7", inStock: true },
      { label: "UK 8", inStock: true },
      { label: "UK 9", inStock: true },
      { label: "UK 10", inStock: false },
      { label: "UK 11", inStock: true },
    ],
    specs: {
      weight: "310g",
      balance: "All-Round",
      flex: "Mid Stability",
      level: "Pro",
    },
    theme: "light",
    badges: ["Best Seller"],
    inStock: true,
  },
  {
    slug: "power-cushion-eclipsion-z3-slate",
    name: "Power Cushion Eclipsion Z3",
    brand: "Yonex",
    series: "Eclipsion",
    category: "shoes",
    price: 12490,
    front: "/products/power-cushion-eclipsion-z3-slate/front.png",
    back: "/products/power-cushion-eclipsion-z3-slate/back.png",
    gallery: ["/products/power-cushion-eclipsion-z3-slate/front.png"],
    colours: [{ name: "Slate Blue / Volt", hex: "#5A7D9A" }],
    sizes: [
      { label: "UK 7", inStock: true },
      { label: "UK 8", inStock: true },
      { label: "UK 9", inStock: true },
      { label: "UK 10", inStock: true },
    ],
    specs: {
      weight: "330g",
      balance: "Locked Stability",
      flex: "Rigid Lateral",
      level: "Pro",
    },
    theme: "light",
    badges: ["Stability"],
    inStock: true,
  },
  {
    slug: "power-cushion-aerus-z-ice",
    name: "Power Cushion Aerus Z2",
    brand: "Yonex",
    series: "Aerus",
    category: "shoes",
    price: 12990,
    compareAtPrice: 14490,
    front: "/products/power-cushion-aerus-z-ice/front.png",
    back: "/products/power-cushion-aerus-z-ice/back.png",
    gallery: ["/products/power-cushion-aerus-z-ice/front.png"],
    colours: [{ name: "Ice Mint / Coral", hex: "#136F75" }],
    sizes: [
      { label: "UK 7", inStock: true },
      { label: "UK 8", inStock: true },
      { label: "UK 9", inStock: false },
      { label: "UK 10", inStock: true },
    ],
    specs: {
      weight: "240g",
      balance: "Featherweight",
      flex: "Responsive",
      level: "Pro",
    },
    theme: "dark",
    badges: ["240g Lightest"],
    inStock: true,
  },
  {
    slug: "power-cushion-cascade-navy",
    name: "Power Cushion Cascade Drive",
    brand: "Yonex",
    series: "Cascade",
    category: "shoes",
    price: 8990,
    front: "/products/power-cushion-cascade-navy/front.png",
    back: "/products/power-cushion-cascade-navy/back.png",
    gallery: ["/products/power-cushion-cascade-navy/front.png"],
    colours: [{ name: "Deep Navy", hex: "#1D3557" }],
    sizes: [
      { label: "UK 7", inStock: true },
      { label: "UK 8", inStock: true },
      { label: "UK 9", inStock: true },
      { label: "UK 10", inStock: true },
    ],
    specs: {
      weight: "305g",
      balance: "All-Round",
      flex: "Flexible Forefoot",
      level: "Intermediate",
    },
    theme: "light",
    badges: ["Club Choice"],
    inStock: true,
  },
  {
    slug: "power-cushion-comfort-z-teal",
    name: "Power Cushion Comfort Z3",
    brand: "Yonex",
    series: "Comfort",
    category: "shoes",
    price: 11990,
    front: "/products/power-cushion-comfort-z-teal/front.png",
    back: "/products/power-cushion-comfort-z-teal/back.png",
    gallery: ["/products/power-cushion-comfort-z-teal/front.png"],
    colours: [{ name: "Glacier White / Teal", hex: "#00A896" }],
    sizes: [
      { label: "UK 7", inStock: true },
      { label: "UK 8", inStock: false },
      { label: "UK 9", inStock: true },
      { label: "UK 10", inStock: true },
    ],
    specs: {
      weight: "325g",
      balance: "Max Cushion",
      flex: "Plush Heel",
      level: "Advanced",
    },
    theme: "dark",
    badges: ["Max Cushion"],
    inStock: true,
  },
  {
    slug: "power-cushion-88-dial-sand",
    name: "Power Cushion 88 Dial 3",
    brand: "Yonex",
    series: "88 Dial",
    category: "shoes",
    price: 13490,
    front: "/products/power-cushion-88-dial-sand/front.png",
    back: "/products/power-cushion-88-dial-sand/back.png",
    gallery: ["/products/power-cushion-88-dial-sand/front.png"],
    colours: [{ name: "White / Gold", hex: "#C2A878" }],
    sizes: [
      { label: "UK 7", inStock: true },
      { label: "UK 8", inStock: true },
      { label: "UK 9", inStock: true },
      { label: "UK 10", inStock: false },
    ],
    specs: {
      weight: "318g",
      balance: "BOA Fit",
      flex: "Locked Arch",
      level: "Pro",
    },
    theme: "light",
    badges: ["BOA Dial"],
    inStock: true,
  },
  {
    slug: "power-cushion-strider-flow",
    name: "Power Cushion Strider Flow",
    brand: "Yonex",
    series: "Strider",
    category: "shoes",
    price: 7490,
    front: "/products/power-cushion-strider-flow/front.png",
    back: "/products/power-cushion-strider-flow/back.png",
    gallery: ["/products/power-cushion-strider-flow/front.png"],
    colours: [{ name: "Slate / Mist", hex: "#4D6D88" }],
    sizes: [
      { label: "UK 7", inStock: true },
      { label: "UK 8", inStock: true },
      { label: "UK 9", inStock: true },
      { label: "UK 10", inStock: true },
    ],
    specs: {
      weight: "295g",
      balance: "All-Round",
      flex: "Radial Blade",
      level: "Intermediate",
    },
    theme: "light",
    badges: ["Value Pro"],
    inStock: true,
  },
  {
    slug: "power-cushion-infinity-navy",
    name: "Power Cushion Infinity 2",
    brand: "Yonex",
    series: "Infinity",
    category: "shoes",
    price: 14990,
    front: "/products/power-cushion-infinity-navy/front.png",
    back: "/products/power-cushion-infinity-navy/back.png",
    gallery: ["/products/power-cushion-infinity-navy/front.png"],
    colours: [{ name: "Metallic Navy", hex: "#1B2E4B" }],
    sizes: [
      { label: "UK 7", inStock: false },
      { label: "UK 8", inStock: true },
      { label: "UK 9", inStock: true },
      { label: "UK 10", inStock: true },
    ],
    specs: {
      weight: "320g",
      balance: "Dual BOA",
      flex: "Carbon Shank",
      level: "Pro",
    },
    theme: "dark",
    badges: ["Dual BOA"],
    inStock: true,
  },

  // BAGS (5 real photos from WhatsApp zip)
  {
    slug: "pro-tournament-bag-white",
    name: "Pro Tournament Bag 92431W",
    brand: "Yonex",
    series: "Tournament",
    category: "bags",
    price: 8490,
    front: "/products/pro-tournament-bag-white/front.png",
    back: "/products/pro-tournament-bag-white/back.png",
    gallery: ["/products/pro-tournament-bag-white/front.png"],
    colours: [{ name: "Pearl White / Flame", hex: "#E85D2A" }],
    sizes: [{ label: "6-Racquet", inStock: true }],
    specs: {
      weight: "1.1 kg",
      balance: "Thermo Lined",
      flex: "Structured",
      level: "Pro",
    },
    theme: "dark",
    badges: ["Tour Spec"],
    inStock: true,
  },
  {
    slug: "team-duffel-92421-crimson",
    name: "Pro Team Duffel 92421",
    brand: "Yonex",
    series: "Duffel",
    category: "bags",
    price: 6990,
    front: "/products/team-duffel-92421-crimson/front.png",
    back: "/products/team-duffel-92421-crimson/back.png",
    gallery: ["/products/team-duffel-92421-crimson/front.png"],
    colours: [{ name: "White / Cobalt / Crimson", hex: "#D62828" }],
    sizes: [{ label: "4-Racquet", inStock: true }],
    specs: {
      weight: "0.95 kg",
      balance: "Shoe Tunnel",
      flex: "Soft Carry",
      level: "Intermediate",
    },
    theme: "dark",
    badges: ["Matchday"],
    inStock: true,
  },
  {
    slug: "pro-racquet-bag-92429-obsidian",
    name: "Pro Hard-Shell 92429",
    brand: "Yonex",
    series: "Pro 9pcs",
    category: "bags",
    price: 10990,
    compareAtPrice: 12490,
    front: "/products/pro-racquet-bag-92429-obsidian/front.png",
    back: "/products/pro-racquet-bag-92429-obsidian/back.png",
    gallery: ["/products/pro-racquet-bag-92429-obsidian/front.png"],
    colours: [
      {
        name: "Obsidian Black",
        hex: "#141414",
        front: "/products/pro-racquet-bag-92429-obsidian/front.png",
        back: "/products/pro-racquet-bag-92429-obsidian/back.png",
      },
      {
        name: "Black / Magenta",
        hex: "#A61C4C",
        front: "/products/pro-9pcs-bag-magenta/front.png",
        back: "/products/pro-9pcs-bag-magenta/back.png",
      },
    ],
    sizes: [{ label: "9-Racquet", inStock: true }],
    specs: {
      weight: "1.45 kg",
      balance: "Molded Shell",
      flex: "Thermo Guard",
      level: "Pro",
    },
    theme: "light",
    badges: ["Flagship Bag"],
    inStock: true,
  },
  {
    slug: "pro-rectangle-bag-navy-gold",
    name: "Pro Rectangle Tour Bag",
    brand: "Yonex",
    series: "Tournament",
    category: "bags",
    price: 7990,
    front: "/products/pro-rectangle-bag-navy-gold/front.png",
    back: "/products/pro-rectangle-bag-navy-gold/back.png",
    gallery: ["/products/pro-rectangle-bag-navy-gold/front.png"],
    colours: [{ name: "Midnight Navy / Gold", hex: "#1E2B48" }],
    sizes: [{ label: "6-Racquet", inStock: true }],
    specs: {
      weight: "1.15 kg",
      balance: "Box Frame",
      flex: "Reinforced",
      level: "Advanced",
    },
    theme: "light",
    badges: ["Box Profile"],
    inStock: true,
  },
  {
    slug: "pro-9pcs-bag-magenta",
    name: "Pro 9-Piece Tour Bag",
    brand: "Yonex",
    series: "Pro 9pcs",
    category: "bags",
    price: 10490,
    front: "/products/pro-9pcs-bag-magenta/front.png",
    back: "/products/pro-9pcs-bag-magenta/back.png",
    gallery: ["/products/pro-9pcs-bag-magenta/front.png"],
    colours: [{ name: "Black / Magenta / Volt", hex: "#A61C4C" }],
    sizes: [{ label: "9-Racquet", inStock: true }],
    specs: {
      weight: "1.35 kg",
      balance: "3-Compartment",
      flex: "Thermo Guard",
      level: "Pro",
    },
    theme: "light",
    badges: ["3-Bay"],
    inStock: true,
  },

  // APPAREL (2 real photos from WhatsApp zip)
  {
    slug: "team-crew-tee-white",
    name: "Pro Team Crew Tee",
    brand: "Yonex",
    series: "Tournament Wear",
    category: "apparel",
    price: 2490,
    front: "/products/team-crew-tee-white/front.png",
    back: "/products/team-crew-tee-white/back.png",
    gallery: ["/products/team-crew-tee-white/front.png"],
    colours: [{ name: "White / Cobalt / Emerald", hex: "#005EB8" }],
    sizes: [
      { label: "S", inStock: true },
      { label: "M", inStock: true },
      { label: "L", inStock: true },
      { label: "XL", inStock: true },
    ],
    specs: {
      weight: "135 gsm",
      balance: "VeryCool Dry",
      flex: "4-Way Stretch",
      level: "Pro",
    },
    theme: "dark",
    badges: ["VeryCool"],
    inStock: true,
  },
  {
    slug: "pro-performance-socks-navy",
    name: "3D Ergo Crew Socks",
    brand: "Yonex",
    series: "Court Basics",
    category: "apparel",
    price: 790,
    front: "/products/pro-performance-socks-navy/front.png",
    back: "/products/pro-performance-socks-navy/back.png",
    gallery: ["/products/pro-performance-socks-navy/front.png"],
    colours: [{ name: "Navy / Volt", hex: "#1B2A4A" }],
    sizes: [
      { label: "25–28 cm", inStock: true },
      { label: "28–30 cm", inStock: true },
    ],
    specs: {
      weight: "68g",
      balance: "Arch Lock",
      flex: "Cushioned Sole",
      level: "Advanced",
    },
    theme: "light",
    badges: ["3D Fit"],
    inStock: true,
  },

  // ACCESSORIES (S6 Accessories Line: Shuttles, Grips, Strings, Bands, Bottles)
  {
    slug: "aerosensa-50-shuttle-tube",
    name: "Aerosensa 50 Feather Tube (12)",
    brand: "Yonex",
    series: "Shuttles",
    category: "accessories",
    price: 3490,
    front: "",
    back: "",
    gallery: [],
    colours: [{ name: "Goose Feather / Speed 77", hex: "#FFFFFF" }],
    sizes: [
      { label: "Speed 77", inStock: true },
      { label: "Speed 78", inStock: true },
    ],
    specs: {
      weight: "12 Shuttles",
      balance: "BWF Approved",
      flex: "Natural Cork",
      level: "Pro",
      accessoryGroup: "Shuttles",
    },
    theme: "light",
    badges: ["Tournament Grade"],
    inStock: true,
  },
  {
    slug: "aerosensa-30-shuttle-tube",
    name: "Aerosensa 30 Club Tube (12)",
    brand: "Yonex",
    series: "Shuttles",
    category: "accessories",
    price: 2690,
    front: "",
    back: "",
    gallery: [],
    colours: [{ name: "Goose Feather / Speed 77", hex: "#FFFFFF" }],
    sizes: [{ label: "Speed 77", inStock: true }],
    specs: {
      weight: "12 Shuttles",
      balance: "Match Flight",
      flex: "Natural Cork",
      level: "Advanced",
      accessoryGroup: "Shuttles",
    },
    theme: "light",
    badges: ["Club Choice"],
    inStock: true,
  },
  {
    slug: "super-grap-ac102ex",
    name: "Super Grap AC102EX (3-Pack)",
    brand: "Yonex",
    series: "Overgrips",
    category: "accessories",
    price: 590,
    front: "/products/super-grap-ac102ex-red/front.png",
    back: "/products/super-grap-ac102ex-red/back.png",
    gallery: [
      "/products/super-grap-ac102ex-red/front.png",
      "/products/super-grap-ac102ex-black/front.png",
    ],
    colours: [
      {
        name: "Crimson Red",
        hex: "#D61F26",
        front: "/products/super-grap-ac102ex-red/front.png",
        back: "/products/super-grap-ac102ex-red/back.png",
      },
      {
        name: "Jet Black",
        hex: "#121212",
        front: "/products/super-grap-ac102ex-black/front.png",
        back: "/products/super-grap-ac102ex-black/back.png",
      },
    ],
    sizes: [{ label: "0.6mm × 1200mm", inStock: true }],
    specs: {
      weight: "28g",
      balance: "Wet Tack",
      flex: "Polyurethane",
      level: "Pro",
      accessoryGroup: "Grips",
    },
    theme: "light",
    badges: ["#1 Grip"],
    inStock: true,
  },
  {
    slug: "super-grap-roll-volt",
    name: "Super Grap Bulk Roll (30-Pack)",
    brand: "Yonex",
    series: "Overgrips",
    category: "accessories",
    price: 3990,
    front: "/products/super-grap-roll-volt/front.png",
    back: "/products/super-grap-roll-volt/back.png",
    gallery: ["/products/super-grap-roll-volt/front.png"],
    colours: [{ name: "Citrus Volt", hex: "#8FA81E" }],
    sizes: [{ label: "30 Grips", inStock: true }],
    specs: {
      weight: "240g",
      balance: "Wet Tack",
      flex: "Pro Roll",
      level: "Pro",
      accessoryGroup: "Grips",
    },
    theme: "light",
    badges: ["Team Roll"],
    inStock: true,
  },
  {
    slug: "bg80-power-string",
    name: "BG80 Power String (10m)",
    brand: "Yonex",
    series: "Strings",
    category: "accessories",
    price: 890,
    front: "",
    back: "",
    gallery: [],
    colours: [{ name: "Bright White", hex: "#FFFFFF" }],
    sizes: [{ label: "0.68mm × 10m", inStock: true }],
    specs: {
      weight: "0.68mm",
      balance: "Hard Feeling",
      flex: "Vectran Core",
      level: "Pro",
      accessoryGroup: "Strings",
    },
    theme: "light",
    badges: ["Hard Hitting"],
    inStock: true,
  },
  {
    slug: "exbolt-63-string",
    name: "Exbolt 63 Repulsion String",
    brand: "Yonex",
    series: "Strings",
    category: "accessories",
    price: 990,
    front: "",
    back: "",
    gallery: [],
    colours: [{ name: "Obsidian Black", hex: "#141414" }],
    sizes: [{ label: "0.63mm × 10m", inStock: true }],
    specs: {
      weight: "0.63mm",
      balance: "High Repulsion",
      flex: "Forged Fiber",
      level: "Pro",
      accessoryGroup: "Strings",
    },
    theme: "light",
    badges: ["0.63mm Quick"],
    inStock: true,
  },
  {
    slug: "ac489-wristband-pair",
    name: "Pro Terry Wristband (Pair)",
    brand: "Yonex",
    series: "Bands & Towels",
    category: "accessories",
    price: 490,
    front: "",
    back: "",
    gallery: [],
    colours: [{ name: "Pure Black", hex: "#000000" }],
    sizes: [{ label: "80mm × 100mm", inStock: true }],
    specs: {
      weight: "42g",
      balance: "High Absorb",
      flex: "Cotton Knit",
      level: "Intermediate",
      accessoryGroup: "Bands",
    },
    theme: "light",
    badges: ["Sweat Lock"],
    inStock: true,
  },
  {
    slug: "ac1051-tournament-towel",
    name: "Tour Cotton Court Towel",
    brand: "Yonex",
    series: "Bands & Towels",
    category: "accessories",
    price: 1290,
    front: "",
    back: "",
    gallery: [],
    colours: [{ name: "Monochrome Black", hex: "#000000" }],
    sizes: [{ label: "40cm × 100cm", inStock: true }],
    specs: {
      weight: "210g",
      balance: "100% Cotton",
      flex: "Looped Pile",
      level: "Pro",
      accessoryGroup: "Bands",
    },
    theme: "light",
    badges: ["Court Side"],
    inStock: true,
  },
  {
    slug: "ac589-court-bottle",
    name: "Insulated Court Bottle (1L)",
    brand: "Yonex",
    series: "Hydration",
    category: "accessories",
    price: 1490,
    front: "",
    back: "",
    gallery: [],
    colours: [{ name: "Matte Black", hex: "#111111" }],
    sizes: [{ label: "1000 ml", inStock: true }],
    specs: {
      weight: "320g",
      balance: "Double Wall",
      flex: "18/8 Steel",
      level: "Pro",
      accessoryGroup: "Bottles",
    },
    theme: "light",
    badges: ["24h Cold"],
    inStock: true,
  },
  {
    slug: "ac590-squeeze-bottle",
    name: "Match Squeeze Bottle (750ml)",
    brand: "Yonex",
    series: "Hydration",
    category: "accessories",
    price: 690,
    front: "",
    back: "",
    gallery: [],
    colours: [{ name: "White / Black", hex: "#FFFFFF" }],
    sizes: [{ label: "750 ml", inStock: true }],
    specs: {
      weight: "95g",
      balance: "Fast Valve",
      flex: "BPA Free",
      level: "Intermediate",
      accessoryGroup: "Bottles",
    },
    theme: "light",
    badges: ["Quick Sip"],
    inStock: true,
  },
];

const PRODUCT_DESCRIPTIONS: Record<string, string> = {
  "astrox-100-zz-kurenai":
    "Flagship Yonex Astrox 100 ZZ Kurenai built for pro attacking play, pairing a head-heavy frame with an extra-stiff shaft for steep downward smashes and crisp backcourt control.",
  "astrox-88d-pro-silver":
    "Pro-tour rear-court powerhouse in the Astrox series featuring a head-heavy balance and stiff shaft engineered for heavy attacking clears and decisive doubles smashes.",
  "arcsaber-11-pro-emerald":
    "Even-balanced Arcsaber frame designed for all-round pro control, combining a stiff shaft and shuttle-hold response for pinpoint placement and crisp defensive blocks.",
  "nanoflare-1000-z-volt":
    "Flagship head-light speed frame with an extra-stiff shaft engineered for explosive swing acceleration, rapid flat drives, and quick net interceptions.",
  "duora-z-strike-pearl":
    "Dual-profile 3U tournament racquet balancing an extra-stiff shaft with even balance to transition smoothly between forehand power drives and rapid backhand defense.",
  "astrox-99-pro-cherry":
    "Tour-grade head-heavy singles frame calibrated for deep shuttle dwell and heavy overhead smashes from the back tramlines.",
  "nanoflare-800-pro":
    "Head-light 4U speed frame with a stiff shaft tuned for fast doubles flat exchanges, quick drive defense, and agile net play.",
  "arcsaber-7-pro-tour":
    "Intermediate even-balance racquet with a medium-flex shaft offering forgiving shuttle hold, consistent timing, and balanced court coverage.",
  "astrox-77-pro-blaze":
    "Accessible head-heavy attacking racquet with a medium-flex shaft that boosts clear length and smash punch without overly demanding timing.",
  "nanoflare-700-pro-cyan":
    "Lightweight 5U head-light frame with a medium shaft engineered for effortless racket-head speed and fluid front-court maneuverability.",
  "power-cushion-65z3-sand":
    "All-round Yonex Power Cushion 65Z3 tour shoe delivering balanced shock absorption, mid-stability chassis support, and confident indoor court grip.",
  "power-cushion-eclipsion-z3-slate":
    "Heavy-duty stability court chassis with rigid lateral reinforcement built to anchor aggressive lunges and rapid directional recoveries.",
  "power-cushion-aerus-z-ice":
    "Featherweight 240g badminton shoe pairing responsive Power Cushion+ impact absorption with a breathable chassis for ultra-quick footwork.",
  "power-cushion-cascade-navy":
    "Versatile club-level court shoe with a flexible forefoot and all-round cushioning built for comfortable multi-session indoor movement.",
  "power-cushion-comfort-z-teal":
    "Max-cushion badminton footwear featuring plush heel shock absorption to reduce joint fatigue during long singles and doubles matches.",
  "power-cushion-88-dial-sand":
    "Precision BOA Dial fit court shoe offering micro-adjustable arch lockdown and uniform upper tension for rapid court cuts.",
  "power-cushion-strider-flow":
    "Dependable 295g court shoe equipped with a Radial Blade non-marking sole for reliable multi-directional indoor traction.",
  "power-cushion-infinity-navy":
    "Dual BOA closure tour shoe built with a carbon shank and dual-zone lockdown for pro-level heel and forefoot stability.",
  "pro-tournament-bag-white":
    "Structured 6-racquet thermo-lined Yonex tournament carry with dedicated gear organization for match travel.",
  "team-duffel-92421-crimson":
    "Matchday 4-racquet duffel bag featuring a dedicated shoe tunnel and soft-carry ergonomic straps.",
  "pro-racquet-bag-92429-obsidian":
    "Flagship 9-racquet molded hard-shell bag with Thermo Guard protection to shield frames and strings from heat.",
  "pro-rectangle-bag-navy-gold":
    "Box-frame 6-racquet rectangular tour bag with reinforced structure that keeps frames organized and upright courtside.",
  "pro-9pcs-bag-magenta":
    "Spacious 3-compartment 9-racquet tour bag with Thermo Guard lining for carrying tournament frames, apparel, and court shoes.",
  "team-crew-tee-white":
    "Lightweight 135 gsm tournament crew tee crafted with VeryCool Dry moisture control and 4-way stretch for unrestricted overhead swings.",
  "pro-performance-socks-navy":
    "Cushioned-sole 3D ergo crew socks with targeted arch lock support to reduce slippage inside badminton court shoes.",
  "aerosensa-50-shuttle-tube":
    "BWF-approved tournament goose feather shuttlecocks (Speed 77, tube of 12) with natural cork bases for consistent flight stability.",
  "aerosensa-30-shuttle-tube":
    "Match-grade goose feather shuttlecocks (Speed 77, tube of 12) balancing crisp flight trajectory and durability for club sessions.",
  "super-grap-ac102ex":
    "Signature polyurethane wet-tack overgrip (3-pack) offering high moisture absorption and slip-free racket handle control.",
  "super-grap-roll-volt":
    "Tournament 30-pack bulk roll of Super Grap polyurethane overgrips with wet-tack surface feel for frequent regripping.",
  "bg80-power-string":
    "0.68mm Vectran-core hard-feeling Yonex string (10m set) engineered for crisp shuttle repulsion and sharp smash bite.",
  "exbolt-63-string":
    "Ultra-thin 0.63mm forged-fiber high-repulsion string built for explosive shuttle speed and resonant clear feedback.",
  "ac489-wristband-pair":
    "High-absorbency cotton-knit wristband pair designed to wick forearm sweat away during humid indoor rallies.",
  "ac1051-tournament-towel":
    "100% cotton looped-pile courtside tournament towel (40cm × 100cm) tailored for quick between-point wipe downs.",
  "ac589-court-bottle":
    "Double-wall 18/8 stainless steel 1L insulated bottle keeping hydration cold throughout full tournament schedules.",
  "ac590-squeeze-bottle":
    "BPA-free 750ml fast-valve court squeeze bottle engineered for quick hydration between games.",
};

export const PRODUCTS: Product[] = RAW_PRODUCTS.map((product) => ({
  ...product,
  description:
    PRODUCT_DESCRIPTIONS[product.slug] ??
    `${product.brand} ${product.series} ${product.name} (${product.specs.weight}, ${product.specs.balance}, ${product.specs.flex}) engineered for ${product.specs.level.toLowerCase()} badminton play.`,
  front: assetUrl(product.front),
  back: assetUrl(product.back),
  gallery: product.gallery.map((g) => assetUrl(g)),
  colours: product.colours.map((c) => ({
    ...c,
    front: c.front ? assetUrl(c.front) : undefined,
    back: c.back ? assetUrl(c.back) : undefined,
  })),
}));

export function getProductBySlug(slug: string): Product | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}

export function getProductsByCategory(category: ProductCategory): Product[] {
  return PRODUCTS.filter((p) => p.category === category);
}

export function formatINR(amount: number): string {
  const isWhole = Number.isInteger(amount) || Math.abs(amount - Math.round(amount)) < 1e-9;
  const formatted = amount.toLocaleString("en-IN", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  });
  return `₹${formatted}`;
}
