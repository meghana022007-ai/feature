import { cookies, headers } from "next/headers";
import type { NextRequest } from "next/server";
import { ROLE_PERMISSIONS } from "@/config/admin";
import { getCurrentSessionRecord, isAdminRole } from "@/lib/auth";

export const CATALOG_PREVIEW_COOKIE = "feathers_catalog_preview";
export const PREVIEW_DRAFT_BADGE = "PREVIEW · DRAFT";

/**
 * Hard environment guard: draft catalogue preview is strictly forbidden in
 * production builds and static GitHub Pages exports, even if env vars are set.
 */
export function isCatalogPreviewAllowedInEnv(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  if (process.env.GITHUB_PAGES === "true") return false;
  return true;
}

export function isEnvDevCataloguePreviewFlagSet(): boolean {
  return (
    isCatalogPreviewAllowedInEnv() &&
    process.env.FEATHERS_DEV_CATALOGUE_PREVIEW?.trim().toLowerCase() === "true"
  );
}

/**
 * Strictly opt-in local development sandbox flag allowing draft preview items
 * to be added to cart and tested through checkout using real physicalStock - reservedQty.
 * ALWAYS false in production builds, GitHub Pages exports, or when unset.
 */
export function isDevPreviewBuyableEnabled(): boolean {
  return (
    isEnvDevCataloguePreviewFlagSet() &&
    process.env.FEATHERS_DEV_PREVIEW_BUYABLE?.trim().toLowerCase() === "true"
  );
}

/**
 * Accepts only loopback hosts (localhost, 127.0.0.1, ::1) with optional port.
 */
export function isLoopbackHost(rawHost: string | null | undefined): boolean {
  if (!rawHost) return false;
  const host = rawHost.trim().toLowerCase().split(",")[0]?.trim() || "";
  if (!host) return false;
  if (host.startsWith("[")) {
    const closeIdx = host.indexOf("]");
    if (closeIdx === -1) return false;
    return host.slice(1, closeIdx) === "::1";
  }
  const hostname = host.split(":")[0];
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function isLoopbackForwardedSafe(xff: string | null | undefined): boolean {
  if (!xff) return true;
  const parts = xff
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return true;
  return parts.every((ip) => {
    const low = ip.toLowerCase();
    return low === "127.0.0.1" || low === "::1" || low === "::ffff:127.0.0.1";
  });
}

async function isEnvLoopbackPreviewActiveSsr(): Promise<boolean> {
  if (!isEnvDevCataloguePreviewFlagSet()) return false;
  try {
    const h = await headers();
    const xff = h.get("x-forwarded-for");
    if (!isLoopbackForwardedSafe(xff)) return false;
    const forwardedHost = h.get("x-forwarded-host");
    if (forwardedHost && !isLoopbackHost(forwardedHost)) return false;
    const host = h.get("host");
    return isLoopbackHost(host);
  } catch {
    return false;
  }
}

function isEnvLoopbackPreviewActiveRequest(request: NextRequest): boolean {
  if (!isEnvDevCataloguePreviewFlagSet()) return false;
  if (!isLoopbackForwardedSafe(request.headers.get("x-forwarded-for"))) return false;
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost && !isLoopbackHost(forwardedHost)) return false;
  const hostHeader = request.headers.get("host");
  if (hostHeader) return isLoopbackHost(hostHeader);
  return isLoopbackHost(request.nextUrl.hostname);
}

async function hasAuthorizedPreviewSession(): Promise<boolean> {
  try {
    const session = await getCurrentSessionRecord();
    if (!session || !session.user || !session.user.isActive) return false;
    if (!isAdminRole(session.user.role)) return false;
    return Boolean(ROLE_PERMISSIONS[session.user.role]?.canManageProducts);
  } catch {
    return false;
  }
}

export type CatalogPreviewMode = "env" | "admin" | null;

/**
 * Resolves active preview mode for Server Components (fail-closed).
 */
export async function getCatalogPreviewMode(): Promise<CatalogPreviewMode> {
  if (!isCatalogPreviewAllowedInEnv()) return null;
  if (await isEnvLoopbackPreviewActiveSsr()) return "env";
  try {
    const store = await cookies();
    if (store.get(CATALOG_PREVIEW_COOKIE)?.value !== "1") return null;
  } catch {
    return null;
  }
  return (await hasAuthorizedPreviewSession()) ? "admin" : null;
}

/**
 * Resolves active preview mode for Route Handlers (fail-closed).
 */
export async function getCatalogPreviewModeForRequest(
  request: NextRequest
): Promise<CatalogPreviewMode> {
  if (!isCatalogPreviewAllowedInEnv()) return null;
  if (isEnvLoopbackPreviewActiveRequest(request)) return "env";
  if (request.cookies.get(CATALOG_PREVIEW_COOKIE)?.value !== "1") return null;
  return (await hasAuthorizedPreviewSession()) ? "admin" : null;
}

export async function isCatalogPreviewEnabled(): Promise<boolean> {
  return (await getCatalogPreviewMode()) !== null;
}

export async function isCatalogPreviewEnabledForRequest(
  request: NextRequest
): Promise<boolean> {
  return (await getCatalogPreviewModeForRequest(request)) !== null;
}
