import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "drizzle-kit";

function loadEnvFileIfPresent(filename: string) {
  const filePath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadEnvFileIfPresent(".env.local");
loadEnvFileIfPresent(".env");

function normalizeSslUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const isLocal =
      u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1";
    const sslMode = u.searchParams.get("sslmode")?.toLowerCase();
    const hasLibpqCompat = u.searchParams.get("uselibpqcompat") === "true";
    if (
      !isLocal &&
      !hasLibpqCompat &&
      (!sslMode || sslMode === "require" || sslMode === "prefer" || sslMode === "verify-ca")
    ) {
      u.searchParams.set("sslmode", "verify-full");
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

const migrationUrl =
  process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim();

if (!migrationUrl) {
  throw new Error(
    "Missing DATABASE_URL_UNPOOLED (preferred) or DATABASE_URL for Drizzle migrations."
  );
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: normalizeSslUrl(migrationUrl),
  },
});
