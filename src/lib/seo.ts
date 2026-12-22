import type { Metadata } from "next";
import { SITE } from "@/config/site";
import type { BuyingGuideArticle, GuideFaqItem } from "@/data/guides";
import { PRODUCTS, type Product, type ProductCategory } from "@/data/products";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://feature-kappa.vercel.app"
).replace(/\/$/, "");

export function absoluteUrl(path: string): string {
  if (!path || path === "/") return SITE_URL;
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalized}`;
}

export function formatSeoProductName(brand: string, name: string): string {
  const b = brand.trim();
  const n = name.trim();
  if (!b) return n;
  if (!n) return b;
  if (n.toLowerCase().startsWith(b.toLowerCase())) {
    return n;
  }
  return `${b} ${n}`;
}

export function getCatalogBrands(category?: ProductCategory): string[] {
  const pool = category
    ? PRODUCTS.filter((p) => p.category === category)
    : PRODUCTS;
  return Array.from(new Set(pool.map((p) => p.brand).filter(Boolean)));
}

export const CATEGORY_DISPLAY_NAMES: Record<ProductCategory, string> = {
  racquets: "Badminton Rackets",
  shoes: "Badminton Court Shoes",
  bags: "Badminton Kit Bags",
  apparel: "Badminton Apparel",
  accessories: "Badminton Accessories",
};

export const CATEGORY_SEO: Record<
  ProductCategory,
  {
    title: string;
    description: string;
    keywords: string[];
    displayHeading: string;
    displayDescription: string;
  }
> = {
  racquets: {
    title: "Buy Badminton Rackets Online India (3U, 4U, 5U)",
    description:
      "Shop authentic badminton rackets online in India filtered by 3U, 4U, and 5U frame weight, Head Heavy, Head Light, and Even Balance, shaft flex, and playing style.",
    keywords: [
      "buy badminton racket online",
      "badminton rackets online India",
      "head heavy badminton racket",
      "head light badminton racket",
      "even balance badminton racket",
      "3U vs 4U badminton racket",
      "5U lightweight badminton racket",
      "badminton racket under 15000",
      "badminton racket under 20000",
    ],
    displayHeading: "Badminton Rackets",
    displayDescription: "Find the right racket for your playing style, from powerful smashes to fast, controlled rallies.",
  },
  shoes: {
    title: "Badminton Shoes Online India — Non-Marking Court Footwear",
    description:
      "Shop non-marking indoor badminton shoes in India across UK 7 to UK 11 and foot CM sizing with lateral stability, BOA dial fit, and Power Cushion shock absorption.",
    keywords: [
      "badminton shoes online India",
      "non marking badminton shoes",
      "badminton footwear India",
      "indoor court shoes badminton",
      "lightweight badminton shoes",
      "badminton shoes under 10000",
    ],
    displayHeading: "Badminton Shoes",
    displayDescription: "Move confidently on court with lightweight, comfortable shoes built for grip and stability.",
  },
  bags: {
    title: "Badminton Kit Bags India — 4, 6 & 9-Racket Carry",
    description:
      "Shop tournament badminton kit bags in India with 4-racket duffel, 6-racket thermo-lined, and 9-racket hard-shell compartments plus ventilated shoe tunnels.",
    keywords: [
      "badminton kit bag",
      "badminton bags India",
      "6 racket badminton bag",
      "9 racket thermo bag",
      "badminton duffel bag",
    ],
    displayHeading: "Badminton Kit Bags",
    displayDescription: "Carry everything you need for the court, from everyday practice to competitive tournaments.",
  },
  apparel: {
    title: "Badminton Apparel India — Match Jerseys & Court Socks",
    description:
      "Buy breathable badminton t-shirts, VeryCool quick-dry tournament jerseys, and cushioned 3D-ergo badminton socks designed for humid indoor court play.",
    keywords: [
      "badminton apparel India",
      "badminton t-shirt",
      "badminton jersey",
      "badminton socks",
      "quick dry badminton wear",
    ],
    displayHeading: "Badminton Apparel",
    displayDescription: "Stay comfortable on court with breathable sportswear designed for unrestricted movement.",
  },
  accessories: {
    title: "Badminton Accessories Online — Shuttles, Strings & Grips",
    description:
      "Shop tournament feather shuttlecocks, BG80 & Exbolt 63 badminton strings, Super Grap overgrips, terry wristbands, court towels, and insulated water bottles online.",
    keywords: [
      "badminton accessories online",
      "feather shuttlecock India",
      "badminton string online",
      "badminton overgrip",
      "badminton wristband",
      "tournament shuttlecocks",
    ],
    displayHeading: "Badminton Accessories",
    displayDescription: "Complete your game with strings, grips, towels and everyday court essentials.",
  },
};

export const SUBCATEGORY_SEO: Record<string, { displayHeading: string; displayDescription: string }> = {
  Shuttles: {
    displayHeading: "Shuttlecocks",
    displayDescription: "Find the right shuttlecocks for practice, club games and competitive matches.",
  },
  Strings: {
    displayHeading: "Badminton Strings",
    displayDescription: "Match string thickness, feel and tension to your swing speed and control.",
  },
  Grips: {
    displayHeading: "Badminton Grips",
    displayDescription: "Maintain a confident, slip-free hold across humid court sessions.",
  },
  "Bands & Towels": {
    displayHeading: "Wristbands & Towels",
    displayDescription: "Manage perspiration cleanly without breaking rhythm during matches.",
  },
  Bottles: {
    displayHeading: "Court Water Bottles",
    displayDescription: "Keep water within easy reach between games and court rotations.",
  },
};

export function getSubcategoryDisplay(category: ProductCategory, groupParam: string | null): { displayHeading: string; displayDescription: string } | null {
  if (category !== "accessories" || !groupParam) return null;
  const normalizedGroup = groupParam.trim().toLowerCase();
  for (const [key, value] of Object.entries(SUBCATEGORY_SEO)) {
    if (key.toLowerCase() === normalizedGroup) {
      return value;
    }
  }
  return null;
}

export function normalizeCategorySlug(input: string): ProductCategory | null {
  const key = input.trim().toLowerCase();
  if (key === "rackets" || key === "racquets" || key === "racket") {
    return "racquets";
  }
  if (key === "shoes" || key === "footwear") return "shoes";
  if (key === "bags") return "bags";
  if (key === "apparel") return "apparel";
  if (key === "accessories" || key === "essentials" || key === "grips" || key === "grip") {
    return "accessories";
  }
  return null;
}

export function getHomeMetadata(): Metadata {
  const activeBrands = getCatalogBrands();
  const brandPhrase = activeBrands.join(", ");
  const title = "Badminton Equipment Online India — Store & Gear | FEATHERS";
  const description = `Buy authentic badminton equipment online at Feathers (${brandPhrase}). Shop 3U/4U/5U rackets, non-marking court shoes, kit bags, shuttlecocks, and custom stringing.`;
  return {
    title,
    description,
    keywords: [
      "badminton equipment online",
      "badminton store online",
      "buy badminton equipment online",
      "badminton products India",
      "badminton sports equipment",
      "badminton gear online",
      "online badminton shop",
      "Feathers Badminton",
    ],
    alternates: {
      canonical: "/",
    },
    openGraph: {
      type: "website",
      url: SITE_URL,
      siteName: SITE.fullName,
      title,
      description,
      images: [
        {
          url: absoluteUrl("/hero/alpine-sky-bg.jpg"),
          width: 1440,
          height: 900,
          alt: "Feathers Badminton alpine sky opening hero with performance racket",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [absoluteUrl("/hero/alpine-sky-bg.jpg")],
    },
  };
}

export function getCollectionMetadata(slug: string): Metadata {
  const cat = normalizeCategorySlug(slug);
  if (!cat) {
    return {
      title: "Collection Not Found | FEATHERS",
      description:
        "The requested badminton equipment collection could not be found.",
      robots: {
        index: false,
        follow: false,
      },
    };
  }
  const seo = CATEGORY_SEO[cat];
  const title = `${seo.title} | FEATHERS`;
  const description = seo.description;
  const canonicalPath = `/collections/${cat}`;

  return {
    title,
    description,
    keywords: seo.keywords,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "website",
      url: absoluteUrl(canonicalPath),
      siteName: SITE.fullName,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

const PRODUCT_KEYWORD_CATEGORY: Record<ProductCategory, string> = {
  racquets: "Badminton Racket",
  shoes: "Court Shoes",
  bags: "Kit Bag",
  apparel: "Apparel",
  accessories: "Accessory",
};

function getProductKeywordNoun(product: Product): string {
  if (product.category === "accessories") {
    const grp = product.specs.accessoryGroup;
    if (grp === "Shuttles") return "Feather Shuttles";
    if (grp === "Strings") return "Badminton String";
    if (grp === "Grips") return "Overgrip";
    if (grp === "Bands") return "Court Essential";
    if (grp === "Bottles") return "Court Bottle";
  }
  return PRODUCT_KEYWORD_CATEGORY[product.category];
}

function buildCompactProductMetaDescription(product: Product): string {
  const priceStr = `₹${product.price.toLocaleString("en-IN")}`;
  const specLine =
    product.category === "racquets"
      ? `${product.specs.weight}, ${product.specs.balance}, ${product.specs.flex} flex (${product.specs.level})`
      : `${product.specs.weight}, ${product.specs.balance} (${product.specs.level})`;
  const baseText = (product.description ?? "").trim();
  const suffix = ` ${specLine} — ${priceStr} at Feathers.`;
  const maxBase = Math.max(48, 158 - suffix.length);
  if (baseText.length <= maxBase && baseText.length + suffix.length <= 160) {
    return `${baseText}${suffix}`;
  }
  const clipped = baseText.slice(0, maxBase).replace(/[\s,;:-]+\S*$/, "");
  const displayName = formatSeoProductName(product.brand, product.name);
  const cleanIntro = clipped ? `${clipped}.` : `${displayName}.`;
  return `${cleanIntro}${suffix}`.slice(0, 160).trim();
}

export function getProductMetadata(product: Product): Metadata {
  const categoryName = CATEGORY_DISPLAY_NAMES[product.category];
  const keywordNoun = getProductKeywordNoun(product);
  const canonicalPath = `/products/${product.slug}`;
  const titleName = formatSeoProductName(product.brand, product.name);
  const title = `${titleName} — ${keywordNoun} | FEATHERS`;
  const description = buildCompactProductMetaDescription(product);

  const ogImg = product.front
    ? absoluteUrl(product.front)
    : absoluteUrl("/hero/arena-racket.png");

  return {
    title,
    description,
    keywords: Array.from(
      new Set([
        product.name,
        formatSeoProductName(product.brand, product.name),
        `${formatSeoProductName(product.brand, product.name)} price`,
        `${product.brand} ${keywordNoun.toLowerCase()}`,
        product.brand,
        product.series,
        categoryName,
        keywordNoun,
        product.specs.level,
        product.specs.weight,
        product.specs.balance,
        ...(product.specs.playStyle ? [product.specs.playStyle] : []),
        ...product.badges,
      ])
    ),
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "website",
      url: absoluteUrl(canonicalPath),
      siteName: SITE.fullName,
      title,
      description,
      images: [
        {
          url: ogImg,
          alt: `${formatSeoProductName(product.brand, product.name)} ${categoryName}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImg],
    },
  };
}

export function getNoIndexMetadata(
  title: string,
  description: string,
  canonicalPath?: string
): Metadata {
  return {
    title: `${title} | FEATHERS`,
    description,
    ...(canonicalPath ? { alternates: { canonical: canonicalPath } } : {}),
    robots: {
      index: false,
      follow: false,
    },
  };
}

export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": ["Organization", "SportingGoodsStore"],
    "@id": `${SITE_URL}#organization`,
    name: SITE.fullName,
    legalName: "Feathers Badminton Pvt. Ltd.",
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: absoluteUrl("/hero/arena-racket.png"),
    },
    image: absoluteUrl("/hero/arena-stadium-bg.jpg"),
    email: "support@feathersbadminton.in",
    telephone: "+91-98000-10001",
    address: {
      "@type": "PostalAddress",
      streetAddress: "100ft Road, Indiranagar",
      addressLocality: "Bengaluru",
      addressRegion: "Karnataka",
      postalCode: "560038",
      addressCountry: "IN",
    },
  };
}

export function buildWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}#website`,
    name: SITE.fullName,
    url: SITE_URL,
    publisher: {
      "@id": `${SITE_URL}#organization`,
    },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function buildProductJsonLd(params: {
  product: Product;
  sku?: string;
  ratingSummary?: { ratingAverage: number; ratingCount: number };
}) {
  const { product, sku, ratingSummary } = params;
  const canonicalUrl = absoluteUrl(`/products/${product.slug}`);
  const images = Array.from(
    new Set([product.front, product.back, ...product.gallery].filter(Boolean))
  ).map(absoluteUrl);
  const categoryName = CATEGORY_DISPLAY_NAMES[product.category];
  const specSummary = [product.specs.weight, product.specs.balance, product.specs.flex]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(", ");
  const desc =
    product.description?.replace(/\s+/g, " ").trim() ||
    `${formatSeoProductName(product.brand, product.name)}${product.series ? ` (${product.series})` : ""}${specSummary ? ` — ${specSummary}` : ""}.`;

  const additionalProperty = [
    product.specs.weight
      ? { "@type": "PropertyValue", name: "Weight", value: product.specs.weight }
      : null,
    product.specs.balance
      ? { "@type": "PropertyValue", name: "Balance", value: product.specs.balance }
      : null,
    product.specs.flex
      ? { "@type": "PropertyValue", name: "Shaft Flexibility", value: product.specs.flex }
      : null,
    product.specs.level
      ? { "@type": "PropertyValue", name: "Player Level", value: product.specs.level }
      : null,
    product.specs.playStyle
      ? { "@type": "PropertyValue", name: "Playing Style", value: product.specs.playStyle }
      : null,
  ].filter(Boolean);

  // NOTE: Offer/price/availability and ProductGroup/variant schemas are intentionally
  // omitted while the storefront runs on UI-only mock data without live backend checkout
  // or verified per-variant SKUs/GTINs.
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": canonicalUrl,
    name: product.name,
    description: desc,
    category: categoryName,
    url: canonicalUrl,
    ...(sku ? { sku } : {}),
    brand: {
      "@type": "Brand",
      name: product.brand,
    },
    ...(images.length > 0 ? { image: images } : {}),
    ...(additionalProperty.length > 0 ? { additionalProperty } : {}),
  };

  if (ratingSummary && ratingSummary.ratingCount > 0) {
    schema.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: ratingSummary.ratingAverage,
      reviewCount: ratingSummary.ratingCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return schema;
}

export function buildCollectionJsonLd(
  category: ProductCategory,
  products: Product[]
) {
  const meta = CATEGORY_SEO[category];
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: meta.displayHeading,
    description: meta.description,
    url: absoluteUrl(`/collections/${category}`),
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: products.length,
      itemListElement: products.slice(0, 24).map((p, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: absoluteUrl(`/products/${p.slug}`),
        name: formatSeoProductName(p.brand, p.name),
      })),
    },
  };
}

export function getTournamentsMetadata(): Metadata {
  const title =
    "Badminton Tournaments India — Bengaluru, Pune & Chennai Draws | FEATHERS";
  const description =
    "View sanctioned Feathers Badminton tournaments, court venues, entry fees, and online registration across singles, doubles, junior, and masters draws in India.";
  return {
    title,
    description,
    keywords: [
      "badminton tournaments India",
      "badminton tournaments Bengaluru",
      "badminton tournaments Pune Chennai",
      "Feathers Badminton draws",
      "badminton tournament registration online",
    ],
    alternates: { canonical: "/tournaments" },
    openGraph: {
      type: "website",
      url: absoluteUrl("/tournaments"),
      siteName: SITE.fullName,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export function getGuidesIndexMetadata(): Metadata {
  const title = "Badminton Equipment Buying Guides — Rackets, Shoes & Bags | FEATHERS";
  const description =
    "Read specialist badminton buying guides covering 3U vs 4U racket weight, Head Heavy vs Head Light balance, non-marking court shoes, string tension, and kit bags.";
  return {
    title,
    description,
    keywords: [
      "badminton equipment buying guides",
      "how to choose a badminton racket",
      "3U vs 4U badminton racket",
      "head heavy vs head light badminton racket",
      "badminton shoe size guide",
      "badminton string tension guide",
      "badminton kit bag guide",
    ],
    alternates: {
      canonical: "/guides",
    },
    openGraph: {
      type: "website",
      url: absoluteUrl("/guides"),
      siteName: SITE.fullName,
      title,
      description,
      images: [
        {
          url: absoluteUrl("/hero/arena-racket.png"),
          alt: "Feathers Badminton Equipment Buying Guides",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [absoluteUrl("/hero/arena-racket.png")],
    },
  };
}

export function getGuideArticleMetadata(guide: BuyingGuideArticle): Metadata {
  const canonicalPath = `/guides/${guide.slug}`;
  const title = `${guide.seoTitle} | FEATHERS`;
  const ogImg = absoluteUrl(guide.coverImage || "/hero/arena-racket.png");
  return {
    title,
    description: guide.metaDescription,
    keywords: Array.from(
      new Set([guide.primaryKeyword, ...guide.secondaryKeywords, guide.category])
    ),
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "article",
      url: absoluteUrl(canonicalPath),
      siteName: SITE.fullName,
      title,
      description: guide.metaDescription,
      images: [
        {
          url: ogImg,
          alt: guide.coverImageAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: guide.metaDescription,
      images: [ogImg],
    },
  };
}

export function buildGuideArticleJsonLd(guide: BuyingGuideArticle) {
  const canonicalUrl = absoluteUrl(`/guides/${guide.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.title,
    description: guide.metaDescription,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": canonicalUrl,
    },
    image: [absoluteUrl(guide.coverImage)],
    articleSection: guide.category,
    keywords: [guide.primaryKeyword, ...guide.secondaryKeywords].join(", "),
    author: {
      "@type": "Organization",
      name: guide.author,
      url: SITE_URL,
    },
    publisher: {
      "@type": "Organization",
      name: SITE.fullName,
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: absoluteUrl("/hero/arena-racket.png"),
      },
    },
  };
}

export function buildFaqJsonLd(faqs: GuideFaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export function buildGuidesCollectionJsonLd(guides: BuyingGuideArticle[]) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Badminton Equipment Buying Guides",
    description:
      "Specialist badminton equipment buying guides covering rackets, court footwear, kit bags, strings, and beginner gear checklists.",
    url: absoluteUrl("/guides"),
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: guides.length,
      itemListElement: guides.map((g, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: absoluteUrl(`/guides/${g.slug}`),
        name: g.title,
      })),
    },
  };
}
