import { and, eq, inArray } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { ensureDbReady } from "@/db/bootstrap";
import { requireCustomerUser } from "@/lib/customerAuth";
import { assertSameOrigin } from "@/lib/server/admin-gateway";
import { isCatalogPreviewEnabledForRequest } from "@/lib/server/catalog-preview";
import { revalidateStorefrontCatalogue } from "@/lib/server/storefront-revalidate";
import {
  getProductReviewsPayload,
  hasCustomerPurchasedProduct,
  ReviewSortOption,
  validateReviewImagesInput,
} from "@/lib/reviews";

const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z
    .string()
    .trim()
    .min(3, "Review title must be at least 3 characters.")
    .max(120, "Review title must be under 120 characters."),
  reviewText: z
    .string()
    .trim()
    .min(15, "Please write at least 15 characters about your experience.")
    .max(2000, "Review text must be under 2000 characters."),
  images: z.array(z.string()).max(3).optional(),
});

async function resolvePublishedProductBySlug(slug: string) {
  await ensureDbReady();
  const db = getDb();
  const [product] = await db
    .select({ id: schema.products.id, slug: schema.products.slug })
    .from(schema.products)
    .where(
      and(
        eq(schema.products.slug, slug),
        eq(schema.products.status, "published")
      )
    )
    .limit(1);
  return product ?? null;
}

async function resolveReadableProductBySlug(
  slug: string,
  allowPreview: boolean
) {
  await ensureDbReady();
  const db = getDb();
  const [product] = await db
    .select({ id: schema.products.id, slug: schema.products.slug })
    .from(schema.products)
    .where(
      allowPreview
        ? and(
            eq(schema.products.slug, slug),
            inArray(schema.products.status, ["published", "draft"])
          )
        : and(
            eq(schema.products.slug, slug),
            eq(schema.products.status, "published")
          )
    )
    .limit(1);
  return product ?? null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const allowPreview = await isCatalogPreviewEnabledForRequest(request);
  const product = await resolveReadableProductBySlug(slug, allowPreview);
  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  const viewer = await requireCustomerUser();
  const url = new URL(request.url);
  const sortParam = url.searchParams.get("sort");
  const sort: ReviewSortOption =
    sortParam === "highest" ||
    sortParam === "lowest" ||
    sortParam === "helpful"
      ? sortParam
      : "recent";

  const ratingParam = url.searchParams.get("rating");
  const parsedRating = ratingParam ? Number(ratingParam) : NaN;
  const ratingFilter =
    Number.isInteger(parsedRating) && parsedRating >= 1 && parsedRating <= 5
      ? parsedRating
      : null;

  const pageParam = Number(url.searchParams.get("page") || "1");
  const pageSizeParam = Number(url.searchParams.get("pageSize") || "50");

  const payload = await getProductReviewsPayload({
    productId: product.id,
    viewerId: viewer?.id ?? null,
    sort,
    ratingFilter,
    page: Number.isFinite(pageParam) ? pageParam : 1,
    pageSize: Number.isFinite(pageSizeParam) ? pageSizeParam : 50,
  });

  return NextResponse.json({
    productId: product.id,
    slug: product.slug,
    isAuthenticated: Boolean(viewer),
    ...payload,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;

  const viewer = await requireCustomerUser();
  if (!viewer) {
    return NextResponse.json(
      { error: "Please sign in to submit a product review." },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  const product = await resolvePublishedProductBySlug(slug);
  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = reviewInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      { error: firstIssue?.message || "Invalid review details." },
      { status: 400 }
    );
  }

  const imageCheck = validateReviewImagesInput(parsed.data.images);
  if (!imageCheck.valid) {
    return NextResponse.json({ error: imageCheck.error }, { status: 400 });
  }

  const db = getDb();
  const [existing] = await db
    .select({ id: schema.productReviews.id })
    .from(schema.productReviews)
    .where(
      and(
        eq(schema.productReviews.productId, product.id),
        eq(schema.productReviews.customerId, viewer.id)
      )
    )
    .limit(1);

  if (existing) {
    return NextResponse.json(
      {
        error:
          "You have already submitted a review for this product. You can edit your existing review instead.",
      },
      { status: 409 }
    );
  }

  const verifiedPurchase = await hasCustomerPurchasedProduct(
    viewer.id,
    product.id
  );

  const [created] = await db
    .insert(schema.productReviews)
    .values({
      productId: product.id,
      customerId: viewer.id,
      rating: parsed.data.rating,
      title: parsed.data.title,
      reviewText: parsed.data.reviewText,
      status: "pending",
      verifiedPurchase,
    })
    .returning({ id: schema.productReviews.id });

  if (created && imageCheck.images.length > 0) {
    await db.insert(schema.reviewImages).values(
      imageCheck.images.map((imageUrl) => ({
        reviewId: created.id,
        imageUrl,
      }))
    );
  }

  return NextResponse.json(
    {
      ok: true,
      reviewId: created.id,
      status: "pending",
      verifiedPurchase,
      message:
        "Thank you! Your review has been submitted and will appear publicly after moderation approval.",
    },
    { status: 201 }
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;

  const viewer = await requireCustomerUser();
  if (!viewer) {
    return NextResponse.json(
      { error: "Please sign in to edit your review." },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  const product = await resolvePublishedProductBySlug(slug);
  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = reviewInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      { error: firstIssue?.message || "Invalid review details." },
      { status: 400 }
    );
  }

  const imageCheck = validateReviewImagesInput(parsed.data.images);
  if (!imageCheck.valid) {
    return NextResponse.json({ error: imageCheck.error }, { status: 400 });
  }

  const db = getDb();
  const [existing] = await db
    .select({ id: schema.productReviews.id })
    .from(schema.productReviews)
    .where(
      and(
        eq(schema.productReviews.productId, product.id),
        eq(schema.productReviews.customerId, viewer.id)
      )
    )
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      { error: "No existing review found to edit." },
      { status: 404 }
    );
  }

  const verifiedPurchase = await hasCustomerPurchasedProduct(
    viewer.id,
    product.id
  );

  await db
    .update(schema.productReviews)
    .set({
      rating: parsed.data.rating,
      title: parsed.data.title,
      reviewText: parsed.data.reviewText,
      status: "pending",
      verifiedPurchase,
      moderationNote: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.productReviews.id, existing.id));

  await db
    .delete(schema.reviewImages)
    .where(eq(schema.reviewImages.reviewId, existing.id));

  if (imageCheck.images.length > 0) {
    await db.insert(schema.reviewImages).values(
      imageCheck.images.map((imageUrl) => ({
        reviewId: existing.id,
        imageUrl,
      }))
    );
  }

  return NextResponse.json({
    ok: true,
    reviewId: existing.id,
    status: "pending",
    verifiedPurchase,
    message:
      "Your updated review has been saved and queued for moderation approval.",
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) return csrfErr;

  const viewer = await requireCustomerUser();
  if (!viewer) {
    return NextResponse.json(
      { error: "Please sign in to delete your review." },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  const product = await resolvePublishedProductBySlug(slug);
  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  const db = getDb();
  const [deleted] = await db
    .delete(schema.productReviews)
    .where(
      and(
        eq(schema.productReviews.productId, product.id),
        eq(schema.productReviews.customerId, viewer.id)
      )
    )
    .returning({ id: schema.productReviews.id });

  if (!deleted) {
    return NextResponse.json(
      { error: "Review not found or belongs to another customer." },
      { status: 404 }
    );
  }

  revalidateStorefrontCatalogue([product.slug]);
  return NextResponse.json({ ok: true, deletedId: deleted.id });
}
