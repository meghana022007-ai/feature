import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin,
  requireAdminApi,
} from "@/lib/server/admin-gateway";
import {
  CATALOG_PREVIEW_COOKIE,
  isCatalogPreviewAllowedInEnv,
  isCatalogPreviewEnabledForRequest,
  isVercelPreviewEnv,
} from "@/lib/server/catalog-preview";
import { revalidateStorefrontCatalogue } from "@/lib/server/storefront-revalidate";

const ToggleSchema = z.object({
  enabled: z.boolean(),
});

const NOINDEX_PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

function shouldUseSecureCookie(request: NextRequest): boolean {
  if (isVercelPreviewEnv()) return true;
  if (request.nextUrl.protocol === "https:") return true;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return proto === "https";
}

export async function GET(request: NextRequest) {
  if (!isCatalogPreviewAllowedInEnv()) {
    return NextResponse.json(
      { available: false, active: false },
      { headers: NOINDEX_PRIVATE_HEADERS }
    );
  }

  const auth = await requireAdminApi(request, "canManageProducts");
  if ("errorResponse" in auth) {
    return NextResponse.json(
      { available: false, active: false },
      { headers: NOINDEX_PRIVATE_HEADERS }
    );
  }

  const active = await isCatalogPreviewEnabledForRequest(request);
  return NextResponse.json(
    { available: true, active },
    { headers: NOINDEX_PRIVATE_HEADERS }
  );
}

export async function POST(request: NextRequest) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;

  if (!isCatalogPreviewAllowedInEnv()) {
    return NextResponse.json(
      { error: "Catalogue preview is disabled in production." },
      { status: 403, headers: NOINDEX_PRIVATE_HEADERS }
    );
  }

  const auth = await requireAdminApi(request, "canManageProducts");
  if ("errorResponse" in auth) return auth.errorResponse;

  const body = await request.json().catch(() => null);
  const parsed = ToggleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid preview payload." }, { status: 400 });
  }

  revalidateStorefrontCatalogue();

  const res = NextResponse.json(
    { available: true, active: parsed.data.enabled },
    { headers: NOINDEX_PRIVATE_HEADERS }
  );

  const secure = shouldUseSecureCookie(request);
  if (parsed.data.enabled) {
    res.cookies.set(CATALOG_PREVIEW_COOKIE, "1", {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 60 * 60 * 8, // 8 hours
    });
  } else {
    res.cookies.set(CATALOG_PREVIEW_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 0,
    });
  }

  return res;
}
