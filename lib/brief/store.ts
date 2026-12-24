import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { briefState, briefs, clients } from "@/lib/db/schema";
import { briefSchema, briefStateSchema, type Brief, type BriefState } from "./schema";

// Phase 1 has one account. Its client row is created from env the first time the job runs.
export async function ensureClient(accountName: string | null) {
  const db = getDb();
  const accountId = process.env.META_AD_ACCOUNT_ID?.trim().replace(/^act_/, "");
  if (!accountId) throw new Error("META_AD_ACCOUNT_ID is not set");

  const [found] = await db.select().from(clients).where(eq(clients.metaAdAccountId, accountId)).limit(1);
  if (found) return found;

  const [created] = await db
    .insert(clients)
    .values({
      name: accountName ?? `Meta ${accountId}`,
      metaAdAccountId: accountId,
      periscopeSpreadsheetId: process.env.PERISCOPE_SPREADSHEET_ID?.trim() ?? "",
      periscopeTabName: process.env.PERISCOPE_TAB_NAME?.trim() || "Periscope Data",
    })
    .returning();
  return created;
}

export async function loadState(clientId: string): Promise<BriefState | null> {
  const [row] = await getDb().select().from(briefState).where(eq(briefState.clientId, clientId)).limit(1);
  if (!row) return null;
  const parsed = briefStateSchema.safeParse(row.payload);
  return parsed.success ? parsed.data : null;
}

export async function saveState(clientId: string, state: BriefState) {
  await getDb()
    .insert(briefState)
    .values({ clientId, payload: state, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: briefState.clientId,
      set: { payload: state, updatedAt: new Date() },
    });
}

export async function saveBrief(clientId: string, brief: Brief) {
  const [row] = await getDb().insert(briefs).values({ clientId, payload: brief }).returning({ id: briefs.id });
  return row.id;
}

/** When the last brief for this client ran, or null before the first one. */
export async function lastRanAt(clientId: string) {
  const [row] = await getDb()
    .select({ ranAt: briefs.ranAt })
    .from(briefs)
    .where(eq(briefs.clientId, clientId))
    .orderBy(desc(briefs.ranAt))
    .limit(1);
  return row?.ranAt ?? null;
}

/** The ad account's timezone, from the latest brief. */
export async function accountTimezone(clientId: string) {
  const [row] = await getDb()
    .select({ timezone: sql<string | null>`${briefs.payload}->'account'->>'timezone'` })
    .from(briefs)
    .where(eq(briefs.clientId, clientId))
    .orderBy(desc(briefs.ranAt))
    .limit(1);
  return row?.timezone ?? null;
}

export async function markNotified(briefId: string) {
  await getDb().update(briefs).set({ notified: true }).where(eq(briefs.id, briefId));
}

export async function briefById(id: string) {
  const [row] = await getDb()
    .select({
      id: briefs.id,
      clientId: briefs.clientId,
      ranAt: briefs.ranAt,
      notified: briefs.notified,
      payload: briefs.payload,
      clientName: clients.name,
    })
    .from(briefs)
    .innerJoin(clients, eq(briefs.clientId, clients.id))
    .where(eq(briefs.id, id))
    .limit(1);
  if (!row) return null;

  const parsed = briefSchema.safeParse(row.payload);
  return { ...row, brief: parsed.success ? parsed.data : null };
}
