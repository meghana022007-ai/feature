import { count } from "drizzle-orm";
import { NextResponse, connection } from "next/server";
import { getDb, schema } from "@/db";
import { ensureDbReady } from "@/db/bootstrap";

export async function GET() {
  await connection();
  try {
    await ensureDbReady();
    const db = getDb();
    await db.select({ value: count() }).from(schema.storeSettings);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
