import fs from "node:fs";
import path from "node:path";
import { isEnvDevCataloguePreviewFlagSet } from "@/lib/server/catalog-preview";

export interface DevRefEntry {
  url: string;
  productPage: string;
  contentType: string;
  brandGroup: string;
  rotateDeg?: number;
  scale?: number;
  whiteLift?: boolean;
}

interface DevRefFile {
  bySlug?: Record<string, DevRefEntry>;
}

const g = globalThis as unknown as {
  __feathersDevRefCache?: { loadedAt: number; bySlug: Record<string, DevRefEntry> };
};

/**
 * Strictly local development loopback reference image lookup.
 * - ALWAYS returns null in production or when FEATHERS_DEV_CATALOGUE_PREVIEW !== "true".
 * - Reads private gitignored catalogue-workspace/reports/verified_live_dev_refs.json.
 * - NEVER writes files to public/, NEVER mutates the database, NEVER marks images approved.
 */
export function getDevReferenceEntry(slug: string): DevRefEntry | null {
  if (!isEnvDevCataloguePreviewFlagSet()) return null;
  try {
    const now = Date.now();
    if (!g.__feathersDevRefCache || now - g.__feathersDevRefCache.loadedAt > 5_000) {
      const fp = path.join(
        process.cwd(),
        "catalogue-workspace",
        "reports",
        "verified_live_dev_refs.json"
      );
      if (!fs.existsSync(/*turbopackIgnore: true*/ fp)) {
        g.__feathersDevRefCache = { loadedAt: now, bySlug: {} };
      } else {
        const parsed = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ fp, "utf8")) as DevRefFile;
        g.__feathersDevRefCache = { loadedAt: now, bySlug: parsed.bySlug ?? {} };
      }
    }
    const entry = g.__feathersDevRefCache.bySlug[slug];
    return entry?.url && (/^https:\/\//i.test(entry.url) || entry.url.startsWith("/products/"))
      ? entry
      : null;
  } catch {
    return null;
  }
}

export function getDevReferenceImageUrl(slug: string): string | null {
  return getDevReferenceEntry(slug)?.url ?? null;
}
