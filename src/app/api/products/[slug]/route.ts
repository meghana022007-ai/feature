import { NextResponse, type NextRequest } from "next/server";
import { isCatalogPreviewEnabledForRequest } from "@/lib/server/catalog-preview";
import { getPublishedStorefrontProductBySlug } from "@/lib/server/storefront-products";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const previewActive = await isCatalogPreviewEnabledForRequest(request);
  const result = await getPublishedStorefrontProductBySlug(slug, { previewActive });
  if (!result) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  return NextResponse.json(
    {
      product: result.liveMeta,
      ...(previewActive ? { previewMode: true } : {}),
    },
    previewActive
      ? {
          headers: {
            "Cache-Control": "private, no-store",
            "X-Robots-Tag": "noindex, nofollow",
          },
        }
      : undefined
  );
}
