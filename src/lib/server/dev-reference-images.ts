import fs from "node:fs";
import path from "node:path";
import {
  isCatalogPreviewAllowedInEnv,
  isEnvDevCataloguePreviewFlagSet,
  isVercelPreviewCatalogueEnabled,
  isVercelProductionEnv,
} from "@/lib/server/catalog-preview";

export interface DevRefEntry {
  url: string;
  productPage?: string;
  contentType?: string;
  brandGroup?: string;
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

function loadPreviewRefMap(): Record<string, DevRefEntry> {
  const candidates = [
    path.join(
      process.cwd(),
      "catalogue-workspace",
      "reports",
      "verified_live_dev_refs.json"
    ),
    path.join(process.cwd(), "data", "catalogue", "preview-reference-images.json"),
  ];
  for (const fp of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ fp)) {
      const parsed = JSON.parse(
        fs.readFileSync(/*turbopackIgnore: true*/ fp, "utf8")
      ) as DevRefFile;
      if (parsed.bySlug && typeof parsed.bySlug === "object") {
        return parsed.bySlug;
      }
    }
  }
  return {};
}

/**
 * Preview-only reference image lookup.
 * - ALWAYS returns null in Vercel Production, GitHub Pages, or when preview is disallowed.
 * - Requires either local env dev preview OR an explicitly verified previewActive=true session.
 * - Reads only URL + transform metadata; never writes files to public/ or mutates the database.
 */
export function getDevReferenceEntry(
  slug: string,
  options?: { previewActive?: boolean }
): DevRefEntry | null {
  if (isVercelProductionEnv()) return null;
  if (!isCatalogPreviewAllowedInEnv()) return null;
  if (
    !isEnvDevCataloguePreviewFlagSet() &&
    !isVercelPreviewCatalogueEnabled() &&
    options?.previewActive !== true
  ) {
    return null;
  }
  try {
    const now = Date.now();
    if (!g.__feathersDevRefCache || now - g.__feathersDevRefCache.loadedAt > 5_000) {
      g.__feathersDevRefCache = { loadedAt: now, bySlug: loadPreviewRefMap() };
    }
    const entry = g.__feathersDevRefCache.bySlug[slug];
    return entry?.url && (/^https:\/\//i.test(entry.url) || entry.url.startsWith("/products/"))
      ? entry
      : null;
  } catch {
    return null;
  }
}

export function getDevReferenceImageUrl(
  slug: string,
  options?: { previewActive?: boolean }
): string | null {
  return getDevReferenceEntry(slug, options)?.url ?? null;
}
