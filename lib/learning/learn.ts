import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, desc, eq, gt, isNotNull, isNull, lt, ne } from "drizzle-orm";
import { z } from "zod";
import { claudeModel, getClaude } from "@/lib/claude";
import { getDb } from "@/lib/db";
import { learnRuns } from "@/lib/db/schema";
import { addDays, dayIn } from "@/lib/brief/dates";
import type { Rules } from "@/lib/brief/rules";
import { loadRules } from "@/lib/brief/rule-store";
import { accountTimezone } from "@/lib/brief/store";
import { callLine, feedbackChangedAfter, feedbackSince, lastFeedbackAt, type FeedbackRow } from "./feedback";
import { learnFromChanges } from "./changes";
import { ACTIVE_LESSON_LIMIT, activeLessons, addLesson, removedLessons, type Lesson } from "./lessons";
import { fixedRules } from "./rule-text";

// Maestro turns feedback into lessons about a minute after it comes in, and once more before the morning brief.
// The same run learns from Meta changes made by the people picked on the Lessons page (./changes).
// Only one run per client at a time: a learn_runs row with no finishedAt holds the turn.
// The brief then follows the lessons and sees recent feedback.

const fromRatings = z.object({
  text: z.string(),
  feedbackIds: z.array(z.string()),
});

const learnSchema = z.object({
  add: z.array(fromRatings),
  needsRuleChange: z.array(fromRatings),
});

const systemFor = (rules: Rules) => `You help a Meta ads advisor learn from the people who run the account.

Each morning the advisor recommends budget calls (raise, trim, turn off). People rate each call 👍 or 👎, sometimes with a note: why it is wrong, or what to add. They can also leave a general note that isn't about one call ("call": "General note", no rating), like "don't change budgets on weekends". You run shortly after new feedback comes in, and again before each morning's brief. You get the feedback, the lessons already saved, and lessons a person removed.

Write a new lesson only when the feedback shows something that should change future calls:
- a note that states a preference or a fact that applies beyond that one day ("BBYS always lags a week, don't trim it on 7-day numbers"), or
- a general note that says how things should be done from now on. One is enough, or
- the same kind of call on the same ad set, campaign, or kind of ad set got 👎 two or more times.
A single 👎 without a note is not a lesson. 👍 alone is not a lesson.

Do not write a lesson that:
- says the same thing as a saved lesson, or as one a person removed (a removed lesson was turned down on purpose),
- asks the advisor to write to Meta or to make changes itself. It only recommends,
- goes against the rules below. Put that in needsRuleChange instead.

${fixedRules(rules)}

needsRuleChange: feedback, from a clear note or the same 👎 twice, that the rules above stop the advisor from following. One plain sentence each, at most 220 characters: what people asked for and which rule is in the way, e.g. "Renny asked to wait 5 days before turning off a new video ad set, but the turn-off rule has no waiting time." Leave out anything already said by a saved or removed lesson. At most 2. Usually empty.

Each lesson is one plain sentence a media buyer would write, at most 200 characters. Start with what to do. Name ad sets and campaigns by their readable name, never by id. No field names or jargon. Add at most 3 lessons. feedbackIds are the ids of the feedback each one comes from. Often there is nothing to add: return empty lists.`;

/** What the brief and the learning step see of one piece of feedback. */
export const feedbackForClaude = (row: FeedbackRow) => ({
  id: row.id,
  day: row.day,
  call: callLine(row.targetName, row.action, row.budgetFrom, row.budgetTo),
  reasonGiven: row.reason,
  rating: row.verdict === "up" ? "👍" : row.verdict === "down" ? "👎" : null,
  note: row.note,
  by: row.voterName,
});

export type Learning = {
  lessons: Lesson[];
  recent: FeedbackRow[];
  // Lessons learned since the last brief that are still in use.
  learned: string[];
  // Feedback the fixed rules stop Maestro from following. Shown to people, never saved as a lesson.
  ruleIdeas: string[];
  error: string | null;
};

type RunResult = { startedAt: Date; learned: string[]; ruleIdeas: string[]; error: string | null };

// Wait this long after the last feedback, so a few messages in a row are learned together.
const QUIET_MS = 60_000;
// A run still open after this long died with the server. It stops holding the turn.
const STALE_MS = 10 * 60_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const errorText = (error: unknown) =>
  error instanceof Anthropic.APIError
    ? `Claude API error ${error.status ?? ""}: ${error.message}`
    : error instanceof Error
      ? error.message
      : String(error);

async function claimRun(clientId: string, trigger: string) {
  const db = getDb();
  await db
    .update(learnRuns)
    .set({ finishedAt: new Date(), error: "Stopped before it finished." })
    .where(and(eq(learnRuns.clientId, clientId), isNull(learnRuns.finishedAt), lt(learnRuns.startedAt, new Date(Date.now() - STALE_MS))));
  const [row] = await db
    .insert(learnRuns)
    .values({ clientId, trigger })
    .onConflictDoNothing()
    .returning({ id: learnRuns.id, startedAt: learnRuns.startedAt });
  return row ?? null;
}

/** When the last run that finished cleanly started. Feedback changed after that is new. */
async function lastGoodRunStart(clientId: string, notId: string) {
  const [row] = await getDb()
    .select({ startedAt: learnRuns.startedAt })
    .from(learnRuns)
    .where(and(eq(learnRuns.clientId, clientId), ne(learnRuns.id, notId), isNotNull(learnRuns.finishedAt), isNull(learnRuns.error)))
    .orderBy(desc(learnRuns.startedAt))
    .limit(1);
  return row?.startedAt ?? null;
}

type Learned = { asked: boolean; learned: string[]; ruleIdeas: string[] };

/** Asks Claude for lessons when there is new feedback, and saves them. Throws on failure. */
async function learnFromFeedback(
  clientId: string,
  today: string,
  since: Date | null,
  rules: Rules,
  lessons: Lesson[],
  removed: Lesson[],
): Promise<Learned> {
  const recent = await feedbackSince(clientId, addDays(today, -30));
  const fresh = since ? await feedbackChangedAfter(clientId, since) : new Set(recent.map((r) => r.id));
  if (fresh.size === 0 || recent.length === 0 || lessons.length >= ACTIVE_LESSON_LIMIT) {
    return { asked: false, learned: [], ruleIdeas: [] };
  }

  const input = {
    FEEDBACK: recent.map(feedbackForClaude),
    SAVED_LESSONS: lessons.map((l) => l.text),
    REMOVED_LESSONS: removed.map((l) => l.text),
  };

  const message = await getClaude()
    .messages.stream({
      model: claudeModel(),
      max_tokens: 8000,
      output_config: { effort: "medium", format: zodOutputFormat(learnSchema) },
      system: systemFor(rules),
      messages: [{ role: "user", content: `Today is ${today}.\n\n${JSON.stringify(input)}` }],
    })
    .finalMessage();

  if (message.stop_reason === "refusal") throw new Error("Claude declined");
  if (!message.parsed_output) throw new Error("Claude's answer did not match the shape");

  // Anything not tied to real feedback is dropped.
  const known = new Set(recent.map((r) => r.id));
  const grounded = (items: z.infer<typeof fromRatings>[]) =>
    items
      .map((l) => ({ text: l.text.trim(), feedbackIds: l.feedbackIds.filter((id) => known.has(id)) }))
      .filter((l) => l.text.length > 0 && l.feedbackIds.length > 0);
  const room = ACTIVE_LESSON_LIMIT - lessons.length;
  const picks = grounded(message.parsed_output.add).slice(0, Math.min(3, room));
  // Only new feedback raises a rule question, so the same one is not repeated every run.
  const ruleIdeas = grounded(message.parsed_output.needsRuleChange)
    .filter((idea) => idea.feedbackIds.some((id) => fresh.has(id)))
    .slice(0, 2)
    .map((idea) => idea.text);

  const learned: string[] = [];
  for (const pick of picks) {
    learned.push((await addLesson(clientId, { ...pick, source: "maestro", createdBy: "Maestro" })).text);
  }
  return { asked: true, learned, ruleIdeas };
}

/** Learns from new feedback, then from new Meta changes by the people picked on the Lessons page. Throws on failure. */
async function learn(clientId: string, today: string, since: Date | null, rules: Rules): Promise<Learned> {
  const [lessons, removed] = await Promise.all([activeLessons(clientId), removedLessons(clientId)]);
  const fromFeedback = await learnFromFeedback(clientId, today, since, rules, lessons, removed);

  const saved = [...lessons.map((l) => l.text), ...fromFeedback.learned];
  const fromChanges = await learnFromChanges({
    clientId,
    today,
    since,
    rules,
    saved,
    removed: removed.map((l) => l.text),
    room: ACTIVE_LESSON_LIMIT - saved.length,
  });
  const learned = [...fromFeedback.learned];
  for (const pick of fromChanges.picks) {
    const lesson = await addLesson(clientId, { text: pick.text, changeIds: pick.changeIds, source: "maestro", createdBy: "Maestro" });
    learned.push(lesson.text);
  }
  return {
    asked: fromFeedback.asked || fromChanges.asked,
    learned,
    ruleIdeas: [...fromFeedback.ruleIdeas, ...fromChanges.ruleIdeas],
  };
}

/**
 * One learning run. Waits up to `waitMs` for a run in progress to finish, then gives up and returns null.
 * Never throws: a failure is saved on the run and returned as `error`.
 */
export async function learnNow(
  clientId: string,
  trigger: "feedback" | "morning" | "people",
  options: { today?: string; rules?: Rules; waitMs?: number } = {},
): Promise<RunResult | null> {
  const deadline = Date.now() + (options.waitMs ?? 0);
  let run = await claimRun(clientId, trigger);
  while (!run && Date.now() < deadline) {
    await sleep(10_000);
    run = await claimRun(clientId, trigger);
  }
  if (!run) return null;

  try {
    const [since, rules, timezone] = await Promise.all([
      lastGoodRunStart(clientId, run.id),
      options.rules ?? loadRules(clientId),
      options.today ? null : accountTimezone(clientId),
    ]);
    const today = options.today ?? dayIn(timezone ?? "America/Los_Angeles");
    const result = await learn(clientId, today, since, rules);
    await getDb()
      .update(learnRuns)
      .set({ finishedAt: new Date(), asked: result.asked, learned: result.learned, ruleIdeas: result.ruleIdeas })
      .where(eq(learnRuns.id, run.id));
    return { startedAt: run.startedAt, learned: result.learned, ruleIdeas: result.ruleIdeas, error: null };
  } catch (error) {
    const message = errorText(error);
    await getDb()
      .update(learnRuns)
      .set({ finishedAt: new Date(), error: message.slice(0, 1000) })
      .where(eq(learnRuns.id, run.id))
      .catch(() => {});
    return { startedAt: run.startedAt, learned: [], ruleIdeas: [], error: message };
  }
}

/**
 * Call after saving feedback, inside after(). Waits a minute; if more feedback came in meanwhile,
 * that feedback's own call does the work. Never throws.
 */
export async function learnSoon(clientId: string) {
  try {
    await sleep(QUIET_MS);
    const last = await lastFeedbackAt(clientId);
    if (last && Date.now() - last.getTime() < QUIET_MS - 5_000) return;
    const run = await learnNow(clientId, "feedback", { waitMs: 5 * 60_000 });
    if (run?.error) console.error("learning after feedback failed", run.error);
  } catch (error) {
    console.error("learning after feedback failed", error);
  }
}

/** Finished runs since a moment, oldest first. */
export async function runsSince(clientId: string, after: Date | null, limit = 50) {
  const rows = await getDb()
    .select()
    .from(learnRuns)
    .where(and(eq(learnRuns.clientId, clientId), isNotNull(learnRuns.finishedAt), after ? gt(learnRuns.startedAt, after) : undefined))
    .orderBy(desc(learnRuns.startedAt))
    .limit(limit);
  return rows.reverse();
}

/** Rule ideas from the last two weeks, newest first, without repeats. */
export async function recentRuleIdeas(clientId: string, days = 14) {
  const runs = await runsSince(clientId, new Date(Date.now() - days * 86_400_000));
  return [...new Set(runs.reverse().flatMap((r) => r.ruleIdeas))];
}

/**
 * Before the morning brief: learns from anything not learned yet, then gathers what the brief needs.
 * Never throws: the brief goes out without learning rather than not at all.
 */
export async function learningForBrief(clientId: string, today: string, lastBriefAt: Date | null, rules: Rules): Promise<Learning> {
  try {
    const run = await learnNow(clientId, "morning", { today, rules, waitMs: 3 * 60_000 });
    const [lessons, recent, runs] = await Promise.all([
      activeLessons(clientId),
      feedbackSince(clientId, addDays(today, -30)),
      runsSince(clientId, lastBriefAt),
    ]);
    const inUse = new Set(lessons.map((l) => l.text));
    return {
      lessons,
      recent,
      learned: [...new Set(runs.flatMap((r) => r.learned))].filter((text) => inUse.has(text)),
      ruleIdeas: [...new Set(runs.flatMap((r) => r.ruleIdeas))],
      error: run ? run.error : "Another learning run was still going.",
    };
  } catch (error) {
    return { lessons: [], recent: [], learned: [], ruleIdeas: [], error: errorText(error) };
  }
}

/** The learning run going on now, if any, and the last one that finished. For the Lessons page. */
export async function learningStatus(clientId: string) {
  const db = getDb();
  const [running] = await db
    .select({ trigger: learnRuns.trigger, startedAt: learnRuns.startedAt })
    .from(learnRuns)
    .where(and(eq(learnRuns.clientId, clientId), isNull(learnRuns.finishedAt), gt(learnRuns.startedAt, new Date(Date.now() - STALE_MS))))
    .limit(1);
  const [last] = await db
    .select({ trigger: learnRuns.trigger, finishedAt: learnRuns.finishedAt, learned: learnRuns.learned, error: learnRuns.error })
    .from(learnRuns)
    .where(and(eq(learnRuns.clientId, clientId), isNotNull(learnRuns.finishedAt), eq(learnRuns.asked, true)))
    .orderBy(desc(learnRuns.finishedAt))
    .limit(1);
  return {
    running: running ? { ...running, minutesAgo: Math.floor((Date.now() - running.startedAt.getTime()) / 60_000) } : null,
    last: last ?? null,
  };
}
