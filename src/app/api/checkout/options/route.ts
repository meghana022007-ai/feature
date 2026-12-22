import { eq } from "drizzle-orm";
import { NextResponse, connection, type NextRequest } from "next/server";
import { getDb, schema } from "@/db";
import { ensureDbReady } from "@/db/bootstrap";
import { calculateShippingQuote } from "@/lib/server/shipping-service";

export async function GET(request: NextRequest) {
  await connection();
  await ensureDbReady();
  const db = getDb();

  const pincode = request.nextUrl.searchParams.get("pincode")?.trim() ?? "";
  const subtotalParam = Number(
    request.nextUrl.searchParams.get("subtotalPaise") ?? 0
  );
  const subtotalAfterDiscountPaise =
    Number.isFinite(subtotalParam) && subtotalParam > 0
      ? Math.round(subtotalParam)
      : 0;

  const [settings] = await db
    .select()
    .from(schema.storeSettings)
    .where(eq(schema.storeSettings.id, 1))
    .limit(1);

  const quote = await calculateShippingQuote({
    pincode: pincode || undefined,
    itemsCount: 1,
    subtotalAfterDiscountPaise,
    settings,
  });

  return NextResponse.json(
    {
      provider: quote.provider,
      serviceable: quote.serviceable,
      serviceabilityReason: quote.serviceabilityReason ?? null,
      codEnabled: quote.codEnabled,
      codMaxOrderPaise: quote.codMaxOrderPaise,
      codEligibleForPincode: quote.codEligibleForPincode,
      codEligibleForOrder: quote.codEligibleForOrder,
      codUnavailableReason: quote.codUnavailableReason ?? null,
      freeShippingThresholdPaise: quote.freeShippingThresholdPaise,
      defaultShippingPaise: quote.defaultShippingPaise,
      shippingPaise: quote.shippingPaise,
      estimatedDays: quote.estimatedDays,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
