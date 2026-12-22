import { connection } from "next/server";
import { NextResponse, type NextRequest } from "next/server";
import {
  getCatalogPreviewModeForRequest,
  isCatalogPreviewAllowedInEnv,
} from "@/lib/server/catalog-preview";

const NOINDEX_PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * Lightweight, zero-leak status endpoint for the floating preview bar.
 * Always returns { active: false, mode: null } in production or when preview
 * is inactive / unauthorized. Never exposes admin, user, product, or pricing data.
 */
export async function GET(request: NextRequest) {
  await connection();
  if (!isCatalogPreviewAllowedInEnv()) {
    return NextResponse.json(
      { active: false, mode: null },
      { headers: NOINDEX_PRIVATE_HEADERS }
    );
  }
  const mode = await getCatalogPreviewModeForRequest(request);
  return NextResponse.json(
    { active: mode !== null, mode },
    { headers: NOINDEX_PRIVATE_HEADERS }
  );
}
