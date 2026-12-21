import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { clients, ruleChanges } from "@/lib/db/schema";
import { defaultRules, rulesSchema, type Rules } from "./rules";

// Every save adds a row, so the newest row is the current set and the rest is the change log.

export type RuleChange = { id: string; rules: Rules; changedBy: string; createdAt: Date };

/** Phase 1 has one account. Null until the daily run has created its client row. */
export async function ruleClientId() {
  const accountId = process.env.META_AD_ACCOUNT_ID?.trim().replace(/^act_/, "") ?? "";
  const [row] = await getDb().select({ id: clients.id }).from(clients).where(eq(clients.metaAdAccountId, accountId)).limit(1);
  return row?.id ?? null;
}

// A rule added after a set was saved takes its default.
const read = (saved: unknown) => rulesSchema.parse({ ...defaultRules, ...(saved as object) });

export async function listRuleChanges(clientId: string, limit = 20): Promise<RuleChange[]> {
  const rows = await getDb()
    .select()
    .from(ruleChanges)
    .where(eq(ruleChanges.clientId, clientId))
    .orderBy(desc(ruleChanges.createdAt))
    .limit(limit);
  return rows.map((row) => ({ id: row.id, rules: read(row.rules), changedBy: row.changedBy, createdAt: row.createdAt }));
}

export async function loadRules(clientId: string): Promise<Rules> {
  const [latest] = await listRuleChanges(clientId, 1);
  return latest?.rules ?? defaultRules;
}

export async function saveRules(clientId: string, rules: Rules, changedBy: string) {
  await getDb().insert(ruleChanges).values({ clientId, rules, changedBy });
}
