import { NextResponse, type NextRequest } from "next/server";
import { getPublishedStorefrontProductBySlug } from "@/lib/server/storefront-products";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const result = await getPublishedStorefrontProductBySlug(slug);
  if (!result) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  return NextResponse.json({
    product: result.liveMeta,
  });
}
