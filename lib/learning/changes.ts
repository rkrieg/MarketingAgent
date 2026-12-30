import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { claudeModel, getClaude } from "@/lib/claude";
import { getDb } from "@/lib/db";
import { clients, metaChanges } from "@/lib/db/schema";
import { addDays, briefWindows, dayIn, daysBetween } from "@/lib/brief/dates";
import { isBbys, kpi, money } from "@/lib/brief/facts";
import { loadHistory } from "@/lib/brief/history";
import { readableName } from "@/lib/brief/names";
import type { Rules } from "@/lib/brief/rules";
import { readMetaChanges, type MetaChange } from "@/lib/meta/changes";
import type { PeriscopeData, PeriscopeRow } from "@/lib/periscope/parse";
import { callLine } from "./feedback";
import { fixedRules } from "./rule-text";

// Maestro learns how the account's best people run budgets from what they actually change in Meta.
// The morning run reads the account's change history (read-only) and saves each budget and on/off change
// with what the sheet showed that morning. Learning then reads only the changes made by the people
// picked on the Lessons page (clients.learn_from) and turns habits that repeat into lessons.

export type ChangeRow = typeof metaChanges.$inferSelect;

// How far back the first read goes, and how much history Claude sees each time.
export const HISTORY_DAYS = 90;
// Meta can file a change a little late. Re-reading a short overlap is safe: a change is saved once.
const OVERLAP_MS = 2 * 86_400_000;
// A habit needs this many changes behind it.
const MIN_CHANGES = 3;

const round = (value: number | null, digits = 2) =>
  value === null || !Number.isFinite(value) ? null : Math.round(value * 10 ** digits) / 10 ** digits;
const ratio = (a: number | null | undefined, b: number | null | undefined) =>
  a === null || a === undefined || !b ? null : a / b;

export type SheetIndex = {
  adSet: Map<string, PeriscopeRow[]>;
  campaign: Map<string, PeriscopeRow[]>;
  core: PeriscopeRow[];
  bbys: PeriscopeRow[];
};

export function indexSheet(rows: PeriscopeRow[]): SheetIndex {
  const index: SheetIndex = { adSet: new Map(), campaign: new Map(), core: [], bbys: [] };
  const add = (map: Map<string, PeriscopeRow[]>, key: string, row: PeriscopeRow) => {
    const list = map.get(key);
    if (list) list.push(row);
    else map.set(key, [row]);
  };
  for (const row of rows) {
    if (row.adSetId) add(index.adSet, row.adSetId, row);
    if (row.campaignId) add(index.campaign, row.campaignId, row);
    if (isBbys(row.campaign, row.adSetName)) index.bbys.push(row);
    else if (row.campaignId || row.campaign || row.adSetId) index.core.push(row);
  }
  return index;
}

const window = (k: ReturnType<typeof kpi>) => ({ spend: k.spend, leads: k.leads, cpl: k.cpl, roas: k.roas });

/**
 * What the sheet showed on the morning of a change: the same windows the brief uses, ending the day before.
 * Null when the sheet has no rows for it. All in code, like every other number.
 */
export function changeNumbers(
  change: Pick<MetaChange, "objectId" | "level" | "budgetFrom" | "budgetTo"> & { day: string },
  sheet: SheetIndex,
  lastBudgetChangeDay: string | null,
) {
  const w = briefWindows(change.day);
  const unitRows = ((change.level === "adset" ? sheet.adSet : sheet.campaign).get(change.objectId) ?? []).filter(
    (row) => row.date <= w.yesterday,
  );
  if (unitRows.length === 0) return null;

  const bbys = isBbys(unitRows[0].campaign, unitRows[0].adSetName);
  const account = bbys ? sheet.bbys : sheet.core;
  const d7 = kpi(unitRows, w.d7, w.d7Revenue, null);
  const d14 = kpi(unitRows, w.d14, w.d14Revenue, null);
  const a7 = kpi(account, w.d7, w.d7Revenue, null);
  const a14 = kpi(account, w.d14, w.d14Revenue, null);
  const firstSpend = unitRows.filter((row) => row.spend > 0).map((row) => row.date).sort()[0] ?? null;

  return {
    buyBeforeYouSell: bbys,
    weekday: new Date(`${change.day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }),
    last7Days: window(d7),
    last14Days: window(d14),
    account7Days: { cpl: a7.cpl, roas: a7.roas },
    account14Days: { cpl: a14.cpl, roas: a14.roas },
    cplVsAccount7: round(ratio(d7.cpl, a7.cpl), 3),
    cplVsAccount14: round(ratio(d14.cpl, a14.cpl), 3),
    roasVsAccount14: round(ratio(d14.roas, a14.roas), 3),
    lifetimeSpend: round(unitRows.reduce((sum, row) => sum + row.spend, 0)),
    lifetimeLeads: unitRows.reduce((sum, row) => sum + row.leads, 0),
    daysSpending: firstSpend ? daysBetween(firstSpend, change.day) : null,
    daysSinceLastBudgetChange: lastBudgetChangeDay ? daysBetween(lastBudgetChangeDay, change.day) : null,
    budgetChangePct:
      change.budgetFrom && change.budgetTo ? round(((change.budgetTo - change.budgetFrom) / change.budgetFrom) * 100, 1) : null,
  };
}

/**
 * Reads new changes from Meta's history and saves them with that morning's numbers.
 * The first run reads the last 90 days. Returns how many were new.
 */
export async function syncMetaChanges(clientId: string, timezone: string, periscope: PeriscopeData) {
  const db = getDb();
  const [last] = await db
    .select({ at: sql<string | null>`max(${metaChanges.eventTime})` })
    .from(metaChanges)
    .where(eq(metaChanges.clientId, clientId));
  const since = last?.at
    ? new Date(new Date(last.at).getTime() - OVERLAP_MS)
    : new Date(Date.now() - HISTORY_DAYS * 86_400_000);

  const read = await readMetaChanges(since);
  if (read.length === 0) return 0;

  // Every budget change seen so far, so each change knows how long since the one before it.
  const saved = await db
    .select({ objectId: metaChanges.objectId, eventTime: metaChanges.eventTime, day: metaChanges.day })
    .from(metaChanges)
    .where(and(eq(metaChanges.clientId, clientId), inArray(metaChanges.kind, ["raise", "trim"])));
  const budgetChanges = new Map<string, { time: number; day: string }[]>();
  const note = (objectId: string, time: number, day: string) =>
    budgetChanges.set(objectId, [...(budgetChanges.get(objectId) ?? []), { time, day }]);
  for (const row of saved) note(row.objectId, row.eventTime.getTime(), row.day);
  for (const change of read) {
    if (change.kind === "raise" || change.kind === "trim") {
      note(change.objectId, Date.parse(change.eventTime), dayIn(timezone, new Date(change.eventTime)));
    }
  }

  const sheet = indexSheet(periscope.rows);
  const values = read.map((change) => {
    const time = Date.parse(change.eventTime);
    const day = dayIn(timezone, new Date(time));
    const before = (budgetChanges.get(change.objectId) ?? [])
      .filter((other) => other.time < time)
      .sort((a, b) => b.time - a.time)[0];
    return {
      clientId,
      eventTime: new Date(time),
      day,
      actor: change.actor,
      app: change.app,
      objectId: change.objectId,
      objectName: change.objectName,
      level: change.level,
      kind: change.kind,
      budgetFrom: change.budgetFrom,
      budgetTo: change.budgetTo,
      numbers: changeNumbers({ ...change, day }, sheet, before?.day ?? null),
    };
  });

  const inserted = await db.insert(metaChanges).values(values).onConflictDoNothing().returning({ id: metaChanges.id });
  return inserted.length;
}

/** Who Maestro learns from, and when that list last changed. */
export async function learnFromList(clientId: string) {
  const [row] = await getDb()
    .select({ names: clients.learnFrom, changedAt: clients.learnFromChangedAt })
    .from(clients)
    .where(eq(clients.id, clientId));
  return { names: row?.names ?? [], changedAt: row?.changedAt ?? null };
}

export async function setLearnFrom(clientId: string, names: string[]) {
  await getDb()
    .update(clients)
    .set({ learnFrom: [...new Set(names)].sort(), learnFromChangedAt: new Date() })
    .where(eq(clients.id, clientId));
}

/** Everyone who changed a budget or turned something on or off since `fromDay` (or ever), busiest first. */
export async function changeActors(clientId: string, fromDay = "") {
  const rows = await getDb()
    .select({ actor: metaChanges.actor, changes: sql<number>`count(*)::int` })
    .from(metaChanges)
    .where(and(eq(metaChanges.clientId, clientId), sql`${metaChanges.day} >= ${fromDay}`))
    .groupBy(metaChanges.actor);
  return rows.sort((a, b) => b.changes - a.changes);
}

export async function changesBy(clientId: string, actors: string[], fromDay: string) {
  if (actors.length === 0) return [];
  return getDb()
    .select()
    .from(metaChanges)
    .where(and(eq(metaChanges.clientId, clientId), inArray(metaChanges.actor, actors), sql`${metaChanges.day} >= ${fromDay}`))
    .orderBy(asc(metaChanges.eventTime));
}

export async function changesByIds(ids: string[]) {
  if (ids.length === 0) return [];
  return getDb().select().from(metaChanges).where(inArray(metaChanges.id, ids)).orderBy(asc(metaChanges.eventTime));
}

/** One change in plain words: "Trim Sellers $200 → $160 (-20%)". */
export function changeLine(row: Pick<ChangeRow, "kind" | "objectName" | "budgetFrom" | "budgetTo">) {
  const name = readableName(row.objectName);
  if (row.kind === "off") return `Turned off ${name}`;
  if (row.kind === "on") return `Turned on ${name}`;
  const pct =
    row.budgetFrom && row.budgetTo ? ` (${row.budgetTo > row.budgetFrom ? "+" : ""}${Math.round(((row.budgetTo - row.budgetFrom) / row.budgetFrom) * 100)}%)` : "";
  return `${row.kind === "raise" ? "Raised" : "Trimmed"} ${name} ${money(row.budgetFrom)} → ${money(row.budgetTo)}${pct}`;
}

const fromChanges = z.object({ text: z.string(), changeIds: z.array(z.string()) });
const changeLessonsSchema = z.object({ add: z.array(fromChanges), needsRuleChange: z.array(fromChanges) });

const systemFor = (rules: Rules, people: string, max: number, maxIdeas: number) => `You help a Meta ads advisor learn how the best people on this account run budgets, from the changes they made in Meta.

You get CHANGES: budget raises and trims, and ad sets or campaigns turned on or off, made by ${people} over the last ${HISTORY_DAYS} days. Some went through Power Editor and some through their own Claude ("ads MCP server"). Both are their decisions. Each change has:
- numbersThatMorning: what the sheet showed for that ad set or campaign and for the account, through the day before. ROAS stops 2 more days earlier, because recent revenue is not in yet. cplVsAccount 1.3 means cost per lead was 30% above the account. Null when the sheet had no rows for it.
- advisorSaid: the advisor's own call on it that day. Null when the advisor was not running yet, "no call" when it made none.
- new: changes you have not seen before.

Their changes are the standard. The advisor should decide the way they do. Never write a lesson that corrects them or does it "better" than they did (smaller steps than theirs, fewer reversals, a different launch budget). When they raise and then trim the same budget back, that is how they test, not a mistake.

Only write lessons about calls the advisor makes: raise, trim, or turn off. Launching ad sets, turning things on, and building campaigns are not the advisor's job, so they are context, not lessons.

Find habits that repeat, and write lessons that bring the advisor's calls closer to theirs. Look at:
- when they trim, and by how much (cost per lead against the account over 7 and 14 days, spend, leads),
- when they raise, and by how much (ROAS against the account, leads, days since the last change),
- when they turn things off, and how much a new ad set may spend first,
- how often they touch the same budget, and their step sizes,
- where their change differs from advisorSaid.

Write a lesson only for a habit seen in at least ${MIN_CHANGES} changes, on more than one day. Put every change it comes from in changeIds. Most changes will not make a lesson. One-off changes, launches, and changes the numbers don't explain are not lessons.

Do not write a lesson that:
- says the same thing as a saved lesson, or as one a person removed (a removed lesson was turned down on purpose),
- only describes what they did. Say what the advisor should do,
- asks the advisor to write to Meta or make changes itself. It only recommends,
- goes against the rules below. Put that in needsRuleChange instead.

${fixedRules(rules)}

needsRuleChange: a habit seen in at least ${MIN_CHANGES} changes that the rules above stop the advisor from copying. One plain sentence each, at most 220 characters: what they do and which rule is in the way, e.g. "Renny raises ad sets with 40 to 60 leads when ROAS is 1.5x the account, but a raise needs 100 lifetime leads." Leave out anything a saved or removed lesson already says. At most ${maxIdeas}.

Each lesson is one plain sentence a media buyer would write, at most 200 characters. Start with what to do. Use the habit's numbers ("trim 10 to 15% at a time"). Name ad sets and campaigns by their readable name, never by id. No field names or jargon. Add at most ${max} lessons. Often there is nothing new: return empty lists.`;

export type ChangeLearning = {
  asked: boolean;
  picks: { text: string; changeIds: string[] }[];
  ruleIdeas: string[];
};

/** Asks Claude for lessons when the chosen people have changes it has not seen. Throws on failure. */
export async function learnFromChanges(input: {
  clientId: string;
  today: string;
  since: Date | null;
  rules: Rules;
  saved: string[];
  removed: string[];
  room: number;
}): Promise<ChangeLearning> {
  const none: ChangeLearning = { asked: false, picks: [], ruleIdeas: [] };
  const { names, changedAt } = await learnFromList(input.clientId);
  if (names.length === 0 || input.room <= 0) return none;

  const fromDay = addDays(input.today, -HISTORY_DAYS);
  const changes = await changesBy(input.clientId, names, fromDay);
  // A new person on the list makes all their changes new.
  const allNew = !input.since || (changedAt !== null && changedAt > input.since);
  const fresh = new Set(changes.filter((c) => allNew || c.createdAt > input.since!).map((c) => c.id));
  if (fresh.size === 0) return none;

  // The advisor's own call on each ad set, on the days it ran.
  const history = await loadHistory(fromDay);
  const briefDays = new Set(history.map((d) => d.day));
  const calls = new Map(
    history.flatMap((d) =>
      d.calls.map((c) => [`${d.day}|${c.targetId}`, callLine(c.name, c.rec.action, c.rec.budgetFrom, c.rec.budgetTo)] as const),
    ),
  );

  const catchUp = fresh.size >= 20;
  // Claude quotes short ids (c1, c2, ...) back reliably. Long database ids get mangled, and a lesson with a wrong id is dropped.
  const shortId = new Map(changes.map((c, i) => [c.id, `c${i + 1}`]));
  const realId = new Map(changes.map((c, i) => [`c${i + 1}`, c.id]));
  const items = changes.map((c) => ({
    id: shortId.get(c.id)!,
    day: c.day,
    by: c.actor,
    via: c.app,
    level: c.level === "adset" ? "ad set" : "campaign",
    name: c.objectName,
    change: changeLine(c),
    numbersThatMorning: c.numbers,
    advisorSaid: briefDays.has(c.day) ? (calls.get(`${c.day}|${c.objectId}`) ?? "no call") : null,
    new: fresh.has(c.id),
  }));

  const learned = await askForLessons({
    changes: items,
    people: names,
    today: input.today,
    rules: input.rules,
    saved: input.saved,
    removed: input.removed,
    max: Math.min(catchUp ? 8 : 2, input.room),
    maxIdeas: catchUp ? 3 : 2,
    effort: catchUp ? "high" : "medium",
  });
  return {
    ...learned,
    picks: learned.picks.map((pick) => ({ ...pick, changeIds: pick.changeIds.map((id) => realId.get(id)!).filter(Boolean) })),
  };
}

export type ChangeForClaude = {
  id: string;
  day: string;
  by: string;
  via: string | null;
  level: string;
  name: string;
  change: string;
  numbersThatMorning: unknown;
  advisorSaid: string | null;
  new: boolean;
};

/** The Claude step on its own, so it can be tried without the database. Keeps only lessons with real, new changes behind them. */
export async function askForLessons(input: {
  changes: ChangeForClaude[];
  people: string[];
  today: string;
  rules: Rules;
  saved: string[];
  removed: string[];
  max: number;
  maxIdeas: number;
  effort: "medium" | "high";
}): Promise<ChangeLearning> {
  const message = await getClaude()
    .messages.stream({
      model: claudeModel(),
      // The first read can be 250 changes. Thinking them through takes room.
      max_tokens: 64000,
      output_config: { effort: input.effort, format: zodOutputFormat(changeLessonsSchema) },
      system: systemFor(input.rules, input.people.join(" and "), input.max, input.maxIdeas),
      messages: [
        {
          role: "user",
          content: `Today is ${input.today}.\n\n${JSON.stringify({ CHANGES: input.changes, SAVED_LESSONS: input.saved, REMOVED_LESSONS: input.removed })}`,
        },
      ],
    })
    .finalMessage();

  if (message.stop_reason === "refusal") throw new Error("Claude declined");
  if (!message.parsed_output) throw new Error(`Claude's answer did not match the shape (stopped: ${message.stop_reason})`);

  // A habit needs real changes behind it, and at least one Claude had not seen before.
  const known = new Set(input.changes.map((c) => c.id));
  const fresh = new Set(input.changes.filter((c) => c.new).map((c) => c.id));
  const grounded = (items: z.infer<typeof fromChanges>[]) =>
    items
      .map((l) => ({ text: l.text.trim(), changeIds: [...new Set(l.changeIds.filter((id) => known.has(id)))] }))
      .filter((l) => l.text.length > 0 && l.changeIds.length >= MIN_CHANGES && l.changeIds.some((id) => fresh.has(id)));

  const picks = grounded(message.parsed_output.add).slice(0, input.max);
  console.info(`Learning from Meta changes: Claude proposed ${message.parsed_output.add.length} lessons, kept ${picks.length}.`);
  return {
    asked: true,
    picks,
    ruleIdeas: grounded(message.parsed_output.needsRuleChange)
      .slice(0, input.maxIdeas)
      .map((idea) => idea.text),
  };
}
