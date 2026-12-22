import { Suspense } from "react";
import type { Metadata } from "next";
import { and, eq, inArray } from "drizzle-orm";
import { Product, formatINR } from "@/data/products";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";

export const metadata: Metadata = {
  title: "Shared Wishlist | FEATHERS",
  description: "Read-only shared badminton equipment collection from Feathers.",
  robots: { index: false, follow: false },
};

async function SharedWishlistContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const cleanToken = token.trim();

  if (process.env.GITHUB_PAGES === "true" || !cleanToken) {
    return (
      <div className="site-container max-w-2xl py-16 text-center space-y-5">
        <p className="type-label text-black/50">SHARED WISHLIST</p>
        <h1 className="type-heading">Shared link unavailable</h1>
        <p className="type-body text-black/65">
          This shared wishlist link could not be verified or has been revoked.
        </p>
        <TransitionLink
          href="/collections/racquets"
          className="btn-solid-black px-7 py-3.5 type-label inline-flex"
        >
          Explore Equipment
        </TransitionLink>
      </div>
    );
  }

  const [{ getDb, schema }, { ensureDbReady }] = await Promise.all([
    import("@/db"),
    import("@/db/bootstrap"),
  ]);
  await ensureDbReady();
  const db = getDb();

  const [collection] = await db
    .select({
      id: schema.wishlistCollections.id,
      name: schema.wishlistCollections.name,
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
    return (
      <div className="site-container max-w-2xl py-16 text-center space-y-5">
        <p className="type-label text-black/50">SHARED WISHLIST</p>
        <h1 className="type-heading">Link Expired or Private</h1>
        <p className="type-body text-black/65">
          The owner of this wishlist has made it private or revoked the link.
        </p>
        <TransitionLink
          href="/collections/racquets"
          className="btn-solid-black px-7 py-3.5 type-label inline-flex"
        >
          Browse Catalogue
        </TransitionLink>
      </div>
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

  const dbMap = new Map(dbProducts.map((p) => [p.slug, p]));
  const items = slugs
    .map((slug): Product | null => {
      const dbP = dbMap.get(slug);
      if (!dbP || dbP.status !== "published") return null;
      return {
        slug: dbP.slug,
        name: dbP.name,
        brand: dbP.brand,
        series: dbP.series,
        category:
          dbP.category === "racquets" ||
          dbP.category === "shoes" ||
          dbP.category === "bags" ||
          dbP.category === "apparel"
            ? dbP.category
            : "accessories",
        price: dbP.pricePaise / 100,
        front: dbP.images[0] ?? "",
        back: dbP.images[1] ?? dbP.images[0] ?? "",
        gallery: dbP.images,
        colours: [{ name: "Standard", hex: "#111111" }],
        sizes: [{ label: "Standard", inStock: false }],
        specs: {
          weight: dbP.specs.weight || "",
          balance: dbP.specs.balance || "",
          flex: dbP.specs.flex || "",
          level: "",
        },
        theme: "light",
        badges: dbP.badges,
        inStock: false,
      };
    })
    .filter((p): p is Product => Boolean(p));

  return (
    <div className="site-container space-y-10">
      <div className="border-b border-black pb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="type-label text-black/55 block mb-2">
            READ-ONLY SHARED COLLECTION · {items.length}{" "}
            {items.length === 1 ? "ITEM" : "ITEMS"}
          </span>
          <h1 className="type-display uppercase">{collection.name}</h1>
        </div>
        <TransitionLink href="/wishlist" className="type-label link-underline">
          Open Your Wishlist →
        </TransitionLink>
      </div>

      {items.length === 0 ? (
        <div className="border border-black rounded-[28px] p-12 text-center space-y-4">
          <p className="type-heading text-[24px]">
            This collection has no items yet.
          </p>
          <TransitionLink
            href="/collections/racquets"
            className="btn-solid-black px-7 py-3.5 type-label inline-flex"
          >
            Explore Equipment
          </TransitionLink>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4">
          {items.map((product) => (
            <TransitionLink
              key={product.slug}
              href={`/products/${product.slug}`}
              className="group border border-black/15 rounded-xl p-3 flex flex-col justify-between bg-white hover:border-black/35 hover:shadow-sm transition-all"
            >
              <div className="h-[130px] sm:h-[145px] mb-2.5 rounded-lg bg-[#F5F6F8] flex items-center justify-center p-2.5 overflow-hidden">
                <AccessoryArtwork
                  product={product}
                  className="max-h-[82%] max-w-[82%] object-contain group-hover:scale-105 transition-transform duration-300"
                />
              </div>

              <div className="space-y-2 pt-2 border-t border-black/10">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-black/50 block truncate">
                  {product.brand} · {product.series}
                </span>
                <h2 className="font-semibold text-[13px] sm:text-[14px] leading-snug text-black group-hover:underline underline-offset-2 line-clamp-2">
                  {product.name}
                </h2>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono font-semibold text-[13px] tabular-nums">
                    {formatINR(product.price)}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-black/60">
                    View →
                  </span>
                </div>
              </div>
            </TransitionLink>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SharedWishlistPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <div
      data-theme="light"
      className="min-h-screen bg-white text-black pt-[148px] sm:pt-[152px] md:pt-[144px] pb-24"
    >
      <Suspense
        fallback={
          <div className="site-container type-label">
            LOADING SHARED COLLECTION...
          </div>
        }
      >
        <SharedWishlistContent params={params} />
      </Suspense>
    </div>
  );
}
