import { and, eq } from "drizzle-orm";
import { NextResponse, connection, type NextRequest } from "next/server";
import { getDb, schema } from "@/db";
import { ensureDbReady } from "@/db/bootstrap";
import {
  buildTensionOptionsInRange,
  getPublishedStringCatalog,
  resolveRacketVariantTensionBounds,
  resolveStoreStringingConfig,
  type CatalogStringOption,
} from "@/lib/server/stringing";

export type StringingOptionProduct = CatalogStringOption;

/**
 * Authoritative custom stringing options & variant-specific tension API.
 * Reads store settings from DB (never fabricates a fee or universal tension limit).
 */
export async function GET(request: NextRequest) {
  await connection();
  const slug = request.nextUrl.searchParams.get("slug")?.trim();
  const size = request.nextUrl.searchParams.get("size")?.trim() || null;

  await ensureDbReady();
  const db = getDb();

  const [settingsRows, strings] = await Promise.all([
    db
      .select()
      .from(schema.storeSettings)
      .where(eq(schema.storeSettings.id, 1))
      .limit(1),
    getPublishedStringCatalog(db),
  ]);

  const storeCfg = resolveStoreStringingConfig(settingsRows[0] ?? null);

  let factoryStringing: "unstrung" | "strung" | null = null;
  let variantBounds = null;
  let recommendedTension: string | null = null;

  if (slug) {
    const [racket] = await db
      .select()
      .from(schema.products)
      .where(
        and(
          eq(schema.products.slug, slug),
          eq(schema.products.status, "published")
        )
      )
      .limit(1);

    if (racket) {
      factoryStringing = racket.specs?.factoryStringing ?? null;
      variantBounds = resolveRacketVariantTensionBounds(racket.specs, size);
      if (variantBounds) {
        recommendedTension = `${variantBounds.minLbs}–${variantBounds.maxLbs} lbs`;
      } else if (racket.specs?.recommendedTension) {
        recommendedTension = racket.specs.recommendedTension;
      }
    }
  }

  const tensionOptionsLbs = buildTensionOptionsInRange(variantBounds);
  const hasInStockStrings = strings.some((s) => s.inStock);

  const missingRequirements: string[] = [];
  if (!storeCfg.enabled) {
    missingRequirements.push("customStringingEnabled is false in store_settings");
  }
  if (!storeCfg.configured) {
    missingRequirements.push(
      "customStringingChargePaise is not configured in store_settings"
    );
  }
  if (slug && !variantBounds) {
    missingRequirements.push(
      `Verified manufacturer tension bounds missing for ${slug}${
        size ? ` (${size})` : ""
      }`
    );
  }
  if (!hasInStockStrings) {
    missingRequirements.push("No compatible in-stock badminton strings");
  }

  const serviceAvailable =
    storeCfg.serviceAvailable &&
    hasInStockStrings &&
    (!slug || variantBounds !== null);

  return NextResponse.json({
    serviceAvailable,
    storeServiceConfigured: storeCfg.serviceAvailable,
    isFree: storeCfg.isFree,
    serviceChargePaise: storeCfg.chargePaise,
    factoryStringing,
    racketMinTensionLbs: variantBounds?.minLbs ?? null,
    racketMaxTensionLbs: variantBounds?.maxLbs ?? null,
    recommendedTension,
    tensionOptionsLbs,
    strings,
    missingRequirements,
  });
}
