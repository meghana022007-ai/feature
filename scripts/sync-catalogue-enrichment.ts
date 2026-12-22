#!/usr/bin/env tsx
/**
 * FEATHERS — Idempotent Catalogue Enrichment Sync Script
 *
 * Reads the version-controlled, public, production-safe dataset:
 *   data/catalogue/feathers-catalogue-enrichment.json
 *
 * Updates EXISTING matching products in place inside a single transaction per product:
 *   - name, brand, category, description, highlights, seoTitle, seoDescription, specs (merged)
 *   - approvedImages ONLY when explicitly approvedImages[] is non-empty AND product has no images yet
 *
 * Strictly NEVER modifies:
 *   - pricePaise, compareAtPricePaise, costPricePaise
 *   - stockQty, onlineAllocation, safetyBuffer, reservedQty
 *   - hsnCode, gstRateBps, status, taxConfirmed
 *   - existing slugs, IDs, SKUs, barcodes, or variant rows
 *
 * Usage:
 *   PGLITE_DATA_DIR="./catalogue-workspace/processed/dev-pglite-db" SKIP_DEMO_SEED=true npx tsx scripts/sync-catalogue-enrichment.ts --dry-run
 *   PGLITE_DATA_DIR="./catalogue-workspace/processed/dev-pglite-db" SKIP_DEMO_SEED=true npx tsx scripts/sync-catalogue-enrichment.ts --apply
 */

import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../src/db";
import type { ProductSpecsJson } from "../src/db/schema";

interface EnrichmentEntry {
  slug: string;
  name: string;
  brand: string;
  series: string;
  category: string;
  shortDescription: string;
  description: string;
  highlights: string[];
  specs: Record<string, unknown>;
  seoTitle: string;
  seoDescription: string;
  altText: string;
  approvedImages: string[];
  evidence: {
    sourceUrl: string | null;
    sourceType: string;
    researchDate: string;
    verificationStatus: string;
    specCompleteness: string;
    verifiedFields: string[];
    unresolvedFields: string[];
  };
}

interface EnrichmentFile {
  schemaVersion: string;
  generatedAt: string;
  productCount: number;
  products: EnrichmentEntry[];
}

function mergeSpecsSafely(
  current: ProductSpecsJson | null | undefined,
  incoming: Record<string, unknown>
): ProductSpecsJson {
  const base: Record<string, unknown> = { ...(current ?? {}) };
  const preservedExternalRef = base.externalRef;
  const preservedTaxConfirmed = base.taxConfirmed;
  const preservedRawName = (base.attributes as Record<string, string> | undefined)?.rawNameBackup;

  const allowedKeys = [
    "weight",
    "balance",
    "flex",
    "level",
    "playStyle",
    "accessoryGroup",
    "minTensionLbs",
    "maxTensionLbs",
    "recommendedTension",
    "material",
    "frameMaterial",
    "shaftMaterial",
    "cushioning",
    "stability",
    "outsole",
    "upperMaterial",
    "dimensions",
    "compartments",
    "shoeCompartment",
    "thermalProtection",
    "intendedUsage",
    "featherType",
    "corkType",
    "speed",
    "gauge",
    "length",
    "sizeRange",
    "width",
    "courtType",
    "fit",
    "capacity",
    "gripType",
    "factoryStringing",
  ] as const;

  for (const k of allowedKeys) {
    const val = incoming[k];
    if (val !== undefined && val !== null && val !== "") {
      base[k] = val;
    }
  }

  // Ensure required string fields exist without fabricating values
  if (typeof base.weight !== "string") base.weight = "";
  if (typeof base.balance !== "string") base.balance = "";
  if (typeof base.flex !== "string") base.flex = "";
  if (typeof base.level !== "string") base.level = "";

  // Preserve extra verified fields inside specs.attributes
  const attrs: Record<string, string> = {
    ...((base.attributes as Record<string, string> | undefined) ?? {}),
  };
  if (preservedRawName) attrs.rawNameBackup = preservedRawName;
  for (const extraKey of ["actualWeight", "balancePointMm", "gripSize", "countryOfOrigin", "thickness"]) {
    const v = incoming[extraKey];
    if (typeof v === "string" && v.trim()) attrs[extraKey] = v.trim();
  }
  if (Array.isArray(incoming.technologies) && incoming.technologies.length > 0) {
    attrs.technologies = (incoming.technologies as unknown[])
      .map((x) => String(x))
      .filter(Boolean)
      .join(", ");
  }
  base.attributes = attrs;

  if (preservedExternalRef !== undefined) base.externalRef = preservedExternalRef;
  if (preservedTaxConfirmed !== undefined) base.taxConfirmed = preservedTaxConfirmed;

  return base as unknown as ProductSpecsJson;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has("--apply");
  const dryRun = args.has("--dry-run") || !apply;

  const datasetPath = path.resolve(
    process.cwd(),
    "data",
    "catalogue",
    "feathers-catalogue-enrichment.json"
  );
  if (!fs.existsSync(datasetPath)) {
    throw new Error(`Enrichment dataset not found: ${datasetPath}`);
  }
  const dataset = JSON.parse(fs.readFileSync(datasetPath, "utf8")) as EnrichmentFile;

  const db = getDb();
  let matched = 0;
  let updated = 0;
  let skippedMissing = 0;

  for (const entry of dataset.products) {
    const [existing] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.slug, entry.slug))
      .limit(1);

    if (!existing) {
      skippedMissing += 1;
      continue;
    }
    matched += 1;

    const mergedSpecs = mergeSpecsSafely(existing.specs, entry.specs);
    const nextAttrs = (mergedSpecs.attributes ?? {}) as Record<string, string>;
    if (!nextAttrs.rawNameBackup && existing.name !== entry.name) {
      nextAttrs.rawNameBackup = existing.name;
      mergedSpecs.attributes = nextAttrs;
    }

    const nextDescription =
      entry.description && entry.description.trim().length > 0
        ? entry.description.trim()
        : existing.description;
    const nextHighlights =
      Array.isArray(entry.highlights) && entry.highlights.length > 0
        ? entry.highlights
        : existing.highlights;
    const nextImages =
      existing.images.length === 0 && entry.approvedImages.length > 0
        ? entry.approvedImages
        : existing.images;

    if (!dryRun) {
      await db
        .update(schema.products)
        .set({
          name: entry.name,
          brand: entry.brand,
          category: entry.category,
          description: nextDescription,
          highlights: nextHighlights,
          specs: mergedSpecs,
          seoTitle: entry.seoTitle || existing.seoTitle,
          seoDescription: entry.seoDescription || existing.seoDescription,
          images: nextImages,
          updatedAt: new Date(),
        })
        .where(eq(schema.products.id, existing.id));
    }
    updated += 1;
  }

  console.log(
    JSON.stringify(
      {
        mode: dryRun ? "dry-run" : "apply",
        datasetProducts: dataset.products.length,
        matchedInDb: matched,
        updated,
        skippedNotInDb: skippedMissing,
      },
      null,
      2
    )
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("ENRICHMENT_SYNC_FAILED:", err);
    process.exit(1);
  });
