import { NextResponse, connection } from "next/server";
import { and, eq, gte, isNull, lte, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { ensureDbReady } from "@/db/bootstrap";
import { listPromotions } from "@/lib/server/promotions-service";

export async function GET() {
  await connection();
  await ensureDbReady();
  const db = getDb();
  const now = new Date();

  const [promotions, activeCoupons] = await Promise.all([
    listPromotions(true),
    db
      .select({
        code: schema.coupons.code,
        description: schema.coupons.description,
        discountType: schema.coupons.discountType,
        discountValue: schema.coupons.discountValue,
        minOrderPaise: schema.coupons.minOrderPaise,
        maxDiscountPaise: schema.coupons.maxDiscountPaise,
        categoryLimit: schema.coupons.categoryFilter,
        brandLimit: schema.coupons.brandFilter,
        firstOrderOnly: schema.coupons.firstOrderOnly,
        startsAt: schema.coupons.startsAt,
        expiresAt: schema.coupons.expiresAt,
      })
      .from(schema.coupons)
      .where(
        and(
          eq(schema.coupons.isActive, true),
          lte(schema.coupons.startsAt, now),
          or(isNull(schema.coupons.expiresAt), gte(schema.coupons.expiresAt, now))
        )
      ),
  ]);

  // Only expose public-facing coupons (exclude customer-restricted private invite coupons)
  const publicCoupons = activeCoupons.map((c) => ({
    code: c.code,
    description: c.description,
    discountType: c.discountType,
    discountValue: c.discountValue,
    minOrderPaise: c.minOrderPaise,
    maxDiscountPaise: c.maxDiscountPaise,
    categoryLimit: c.categoryLimit,
    brandLimit: c.brandLimit,
    firstOrderOnly: c.firstOrderOnly,
    endsAt: c.expiresAt ? c.expiresAt.toISOString() : null,
  }));

  return NextResponse.json(
    {
      promotions: promotions.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        description: p.description,
        scopeType: p.scopeType,
        scopeValues: p.scopeValues,
        discountType: p.discountType,
        discountValue: p.discountValue,
        badgeText: p.badgeText,
        endsAt: p.endsAt,
      })),
      coupons: publicCoupons,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
