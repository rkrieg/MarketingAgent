import { and, desc, eq, gt, gte, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { briefs, feedback } from "@/lib/db/schema";
import { money } from "@/lib/brief/facts";
import { dayOf } from "@/lib/brief/history";
import { readableName } from "@/lib/brief/names";
import { briefSchema, type Recommendation } from "@/lib/brief/schema";

// 👍 / 👎 on the calls in a brief, from the app, Slack, or Claude, plus general notes said in Claude.
// The learning step reads them a minute later, and again before the morning brief.

export type Verdict = "up" | "down";
export type Voter = { id: string; name: string; source: "app" | "slack" | "claude" | "extension" };

export type FeedbackRow = typeof feedback.$inferSelect;

export type RatedCall = {
  clientId: string;
  day: string;
  targetId: string;
  name: string;
  rec: Recommendation;
};

/** "Trim Name $500 → $400", the way a person would say the call. A general note has no call. */
export function callLine(name: string | null, action: string | null, from: number | null, to: number | null) {
  if (!name || !action) return "General note";
  if (action === "kill") return `Turn off ${readableName(name)}`;
  return `${action === "raise" ? "Raise" : "Trim"} ${readableName(name)} ${money(from)} → ${money(to)}`;
}

/** The call a brief made on one campaign or ad set, or null when it made none. */
export async function findCall(briefId: string, targetId: string): Promise<RatedCall | null> {
  if (!/^[0-9a-f-]{36}$/i.test(briefId)) return null;
  const [row] = await getDb()
    .select({ clientId: briefs.clientId, payload: briefs.payload })
    .from(briefs)
    .where(eq(briefs.id, briefId))
    .limit(1);
  if (!row) return null;
  const parsed = briefSchema.safeParse(row.payload);
  if (!parsed.success) return null;
  const brief = parsed.data;
  const units = [...brief.campaigns, ...brief.adSetsAndCreatives.groups.flatMap((g) => g.adSets)];
  const unit = units.find((u) => u.id === targetId && u.recommendation);
  if (!unit?.recommendation) return null;
  return { clientId: row.clientId, day: dayOf(brief.asOf), targetId, name: unit.name, rec: unit.recommendation };
}

const oneVote = (call: RatedCall, voter: Voter) =>
  and(
    eq(feedback.clientId, call.clientId),
    eq(feedback.day, call.day),
    eq(feedback.targetId, call.targetId),
    eq(feedback.voter, voter.id),
  );

/**
 * Saves a vote. A new vote replaces the old one. A note sticks while the vote stays the same,
 * so a second 👎 without a note keeps the first note, and switching to 👍 drops it.
 */
export async function saveVote(call: RatedCall, voter: Voter, verdict: Verdict, note?: string | null) {
  const clean = note?.trim() ? note.trim().slice(0, 2000) : null;
  const now = new Date();
  await getDb()
    .insert(feedback)
    .values({
      clientId: call.clientId,
      day: call.day,
      targetId: call.targetId,
      targetName: call.name,
      action: call.rec.action,
      budgetFrom: call.rec.budgetFrom,
      budgetTo: call.rec.budgetTo,
      reason: call.rec.reason,
      verdict,
      note: clean,
      voter: voter.id,
      voterName: voter.name,
      source: voter.source,
    })
    .onConflictDoUpdate({
      target: [feedback.clientId, feedback.day, feedback.targetId, feedback.voter],
      set: {
        verdict,
        note: sql`case when ${feedback.verdict} = excluded.verdict then coalesce(excluded.note, ${feedback.note}) else excluded.note end`,
        voterName: voter.name,
        source: voter.source,
        updatedAt: now,
      },
    });
}

/** A note that isn't about one call, e.g. "don't change budgets on weekends". Each one is its own row. */
export async function saveNote(clientId: string, day: string, voter: Voter, note: string) {
  const [row] = await getDb()
    .insert(feedback)
    .values({
      clientId,
      day,
      note: note.trim().slice(0, 2000),
      voter: voter.id,
      voterName: voter.name,
      source: voter.source,
    })
    .returning({ id: feedback.id });
  return row.id;
}

export async function removeVote(call: RatedCall, voter: Voter) {
  await getDb().delete(feedback).where(oneVote(call, voter));
}

/** Every vote on one day's calls, and the general notes given that day. */
export async function feedbackForDay(clientId: string, day: string) {
  return getDb()
    .select()
    .from(feedback)
    .where(and(eq(feedback.clientId, clientId), eq(feedback.day, day)))
    .orderBy(feedback.createdAt);
}

/** Votes on calls from `fromDay` on, newest first. */
export async function feedbackSince(clientId: string, fromDay: string, limit = 200) {
  return getDb()
    .select()
    .from(feedback)
    .where(and(eq(feedback.clientId, clientId), gte(feedback.day, fromDay)))
    .orderBy(desc(feedback.updatedAt))
    .limit(limit);
}

/** Ids of votes given or changed after a moment. Learning runs only when there is something new. */
export async function feedbackChangedAfter(clientId: string, after: Date) {
  const rows = await getDb()
    .select({ id: feedback.id })
    .from(feedback)
    .where(and(eq(feedback.clientId, clientId), gt(feedback.updatedAt, after)));
  return new Set(rows.map((row) => row.id));
}

export async function feedbackByIds(ids: string[]) {
  if (ids.length === 0) return [];
  return getDb().select().from(feedback).where(inArray(feedback.id, ids));
}

/** When feedback for a client last came in or changed, or null when there is none. */
export async function lastFeedbackAt(clientId: string) {
  const [row] = await getDb()
    .select({ at: sql<Date | null>`max(${feedback.updatedAt})` })
    .from(feedback)
    .where(eq(feedback.clientId, clientId));
  return row?.at ? new Date(row.at) : null;
}

/** Who gave a piece of feedback, for people to read. App and Claude votes carry an email. */
export function voterLabel(row: Pick<FeedbackRow, "source" | "voterName">) {
  const name = row.source === "slack" ? row.voterName : row.voterName.split("@")[0];
  if (row.source === "slack") return `${name} in Slack`;
  if (row.source === "claude") return `${name} in Claude`;
  return row.source === "extension" ? `${name} in Ads Manager` : name;
}
