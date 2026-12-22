import { asc, eq } from "drizzle-orm";
import { NextResponse, connection, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { ensureDbReady } from "@/db/bootstrap";
import { recordAuditLog } from "@/lib/audit";
import { requireAdminApi } from "@/lib/server/admin-gateway";

const CreateTournamentSchema = z.object({
  title: z.string().trim().min(3),
  slug: z.string().trim().min(3).regex(/^[a-z0-9-]+$/),
  city: z.string().trim().min(2),
  venue: z.string().trim().min(3),
  startDate: z.string().trim().min(4),
  category: z.string().trim().min(2),
  entryFeeInr: z.number().int().min(0),
  maxSlots: z.number().int().min(4).max(512),
});

export async function GET() {
  await connection();
  await ensureDbReady();
  const db = getDb();
  const items = await db
    .select()
    .from(schema.tournaments)
    .where(eq(schema.tournaments.isPublished, true))
    .orderBy(asc(schema.tournaments.startDate));
  return NextResponse.json({ tournaments: items });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi(request, "canManageTournaments");
  if ("errorResponse" in auth) return auth.errorResponse;
  const actor = auth.user;

  const body = await request.json().catch(() => null);
  const parsed = CreateTournamentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid tournament" }, { status: 400 });
  }

  await ensureDbReady();
  const db = getDb();
  const [created] = await db
    .insert(schema.tournaments)
    .values({
      title: parsed.data.title,
      slug: parsed.data.slug,
      city: parsed.data.city,
      venue: parsed.data.venue,
      startDate: parsed.data.startDate,
      category: parsed.data.category,
      entryFeePaise: parsed.data.entryFeeInr * 100,
      maxSlots: parsed.data.maxSlots,
      registeredCount: 0,
      isOpen: true,
    })
    .returning();

  await recordAuditLog({
    actor,
    action: "tournament.create",
    entityType: "tournament",
    entityId: created.id,
    afterData: { title: created.title },
  });

  return NextResponse.json({ tournament: created }, { status: 201 });
}
