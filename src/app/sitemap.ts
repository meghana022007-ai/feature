import type { MetadataRoute } from "next";
import { BUYING_GUIDES } from "@/data/guides";
import { PRODUCTS } from "@/data/products";
import { absoluteUrl } from "@/lib/seo";
import { listPublishedStorefrontProducts } from "@/lib/server/storefront-products";

function toBrandSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPaths: Array<{
    path: string;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority: number;
  }> = [
    { path: "/", changeFrequency: "daily", priority: 1.0 },
    { path: "/collections/racquets", changeFrequency: "daily", priority: 0.9 },
    { path: "/collections/shoes", changeFrequency: "daily", priority: 0.9 },
    { path: "/collections/bags", changeFrequency: "weekly", priority: 0.85 },
    { path: "/collections/apparel", changeFrequency: "weekly", priority: 0.8 },
    { path: "/collections/accessories", changeFrequency: "weekly", priority: 0.85 },
    { path: "/brands", changeFrequency: "weekly", priority: 0.8 },
    { path: "/offers", changeFrequency: "daily", priority: 0.8 },
    { path: "/guides", changeFrequency: "weekly", priority: 0.85 },
    { path: "/racket-finder", changeFrequency: "weekly", priority: 0.8 },
    { path: "/court-kit-builder", changeFrequency: "weekly", priority: 0.8 },
    { path: "/studio", changeFrequency: "weekly", priority: 0.8 },
    { path: "/tournaments", changeFrequency: "weekly", priority: 0.75 },
    { path: "/policies/shipping", changeFrequency: "monthly", priority: 0.4 },
    { path: "/policies/returns", changeFrequency: "monthly", priority: 0.4 },
    { path: "/policies/privacy", changeFrequency: "monthly", priority: 0.3 },
    { path: "/policies/terms", changeFrequency: "monthly", priority: 0.3 },
    { path: "/policies/contact", changeFrequency: "monthly", priority: 0.5 },
  ];

  const staticEntries: MetadataRoute.Sitemap = staticPaths.map((item) => ({
    url: absoluteUrl(item.path),
    changeFrequency: item.changeFrequency,
    priority: item.priority,
  }));

  const guideEntries: MetadataRoute.Sitemap = BUYING_GUIDES.map((guide) => ({
    url: absoluteUrl(`/guides/${guide.slug}`),
    changeFrequency: "monthly",
    priority: guide.featured ? 0.85 : 0.8,
  }));

  const isStaticExport = process.env.GITHUB_PAGES === "true";
  const skipLocalPgliteDuringBuild =
    process.env.NEXT_PHASE === "phase-production-build" && !process.env.DATABASE_URL;
  if (!isStaticExport && !skipLocalPgliteDuringBuild) {
    try {
      const liveProducts = await listPublishedStorefrontProducts({
        allowPreview: false,
        includeShowcase: false,
      });
      const brandSlugs = Array.from(
        new Set(
          liveProducts
            .map((p) => toBrandSlug(p.brand))
            .filter((s) => Boolean(s) && s !== "brand-pending")
        )
      );
      const brandEntries: MetadataRoute.Sitemap = brandSlugs.map((slug) => ({
        url: absoluteUrl(`/brands/${slug}`),
        changeFrequency: "weekly",
        priority: 0.75,
      }));
      const productEntries: MetadataRoute.Sitemap = liveProducts.map((product) => ({
        url: absoluteUrl(`/products/${product.slug}`),
        changeFrequency: "weekly",
        priority: product.badges.length > 0 ? 0.85 : 0.75,
      }));
      return [...staticEntries, ...brandEntries, ...guideEntries, ...productEntries];
    } catch {
      // Never emit static demo products on database errors outside static export
      return [...staticEntries, ...guideEntries];
    }
  }

  if (isStaticExport) {
    const productEntries: MetadataRoute.Sitemap = PRODUCTS.map((product) => ({
      url: absoluteUrl(`/products/${product.slug}`),
      changeFrequency: "weekly",
      priority: product.badges.length > 0 ? 0.85 : 0.75,
    }));
    return [...staticEntries, ...guideEntries, ...productEntries];
  }

  return [...staticEntries, ...guideEntries];
}
