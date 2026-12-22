import { and, eq, inArray } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, schema } from "@/db";
import { ensureDbReady } from "@/db/bootstrap";

/**
 * Public read-only shared wishlist endpoint.
 * Strictly returns ONLY public product metadata and collection title;
 * never exposes customer name, email, phone, userId, addresses, or orders.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const cleanToken = token.trim();
  if (!cleanToken) {
    return NextResponse.json({ error: "Shared wishlist not found." }, { status: 404 });
  }

  await ensureDbReady();
  const db = getDb();

  const [collection] = await db
    .select({
      id: schema.wishlistCollections.id,
      name: schema.wishlistCollections.name,
      isPublic: schema.wishlistCollections.isPublic,
    })
    .from(schema.wishlistCollections)
    .where(
      and(
        eq(schema.wishlistCollections.shareToken, cleanToken),
        eq(schema.wishlistCollections.isPublic, true)
      )
    )
    .limit(1);

  if (!collection) {
    return NextResponse.json(
      { error: "This shared wishlist link is inactive or revoked." },
      { status: 404 }
    );
  }

  const savedRows = await db
    .select({ productSlug: schema.customerWishlists.productSlug })
    .from(schema.customerWishlists)
    .where(eq(schema.customerWishlists.collectionId, collection.id));

  const slugs = savedRows.map((r) => r.productSlug);
  const dbProducts =
    slugs.length > 0
      ? await db
          .select()
          .from(schema.products)
          .where(inArray(schema.products.slug, slugs))
      : [];

  const prodMap = new Map(dbProducts.map((p) => [p.slug, p]));
  const items = slugs
    .map((slug) => {
      const dbP = prodMap.get(slug);
      if (!dbP || dbP.status !== "published") return null;
      return {
        slug,
        name: dbP.name,
        brand: dbP.brand,
        series: dbP.series,
        category: dbP.category,
        pricePaise: dbP.pricePaise,
        compareAtPricePaise: dbP.compareAtPricePaise,
        image: dbP.images?.[0] ?? "",
        specs: dbP.specs
          ? (() => {
              const { internalMeta: _internalMeta, ...publicSpecs } = dbP.specs;
              void _internalMeta;
              return publicSpecs;
            })()
          : undefined,
      };
    })
    .filter(Boolean);

  return NextResponse.json({
    collection: {
      name: collection.name,
      itemCount: items.length,
    },
    items,
  });
}
