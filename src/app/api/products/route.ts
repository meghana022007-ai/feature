import { NextResponse, type NextRequest } from "next/server";
import {
  filterAndSortProducts,
  parseCollectionFilterParams,
} from "@/lib/collectionFilter";
import {
  buildProductSearchText,
  matchesSearchQuery,
  scoreSearchProduct,
} from "@/lib/search";
import { isCatalogPreviewEnabledForRequest } from "@/lib/server/catalog-preview";
import { listPublishedStorefrontProducts } from "@/lib/server/storefront-products";

export async function GET(request: NextRequest) {
  const filterState = parseCollectionFilterParams(request.nextUrl.searchParams);
  const q = filterState.q;
  const previewActive = await isCatalogPreviewEnabledForRequest(request);

  const enriched = await listPublishedStorefrontProducts({ previewActive });

  // Search match before facet filtering so facet counts reflect search query
  const searchMatched = enriched.filter((p) => {
    if (!q) return true;
    return matchesSearchQuery(buildProductSearchText(p), q);
  });

  const { products: filtered, facets } = filterAndSortProducts(
    searchMatched,
    filterState
  );

  // When searching with default sort, surface the strongest relevance matches first
  const ordered =
    q && filterState.sort === "featured"
      ? [...filtered].sort(
          (a, b) => scoreSearchProduct(b, q) - scoreSearchProduct(a, q)
        )
      : filtered;

  const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? "0");
  const limited =
    Number.isFinite(limitParam) && limitParam > 0
      ? ordered.slice(0, Math.min(limitParam, 50))
      : ordered;

  return NextResponse.json(
    {
      products: limited,
      facets,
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
