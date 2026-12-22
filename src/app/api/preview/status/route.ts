import { NextResponse, type NextRequest } from "next/server";
import {
  getCatalogPreviewModeForRequest,
  isCatalogPreviewAllowedInEnv,
} from "@/lib/server/catalog-preview";

/**
 * Lightweight, zero-leak status endpoint for the floating dev preview bar.
 * Always returns { active: false, mode: null } in production or when preview
 * is inactive. Never exposes admin, user, product, or pricing data.
 */
export async function GET(request: NextRequest) {
  if (!isCatalogPreviewAllowedInEnv()) {
    return NextResponse.json(
      { active: false, mode: null },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }
  const mode = await getCatalogPreviewModeForRequest(request);
  return NextResponse.json(
    { active: mode !== null, mode },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
