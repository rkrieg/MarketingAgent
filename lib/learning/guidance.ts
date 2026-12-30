import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { claudeModel, getClaude } from "@/lib/claude";
import { getDb } from "@/lib/db";
import { guidance, learnRuns } from "@/lib/db/schema";
import type { Rules } from "@/lib/brief/rules";
import { activeLessons, addLesson, editLesson, removedLessons } from "./lessons";
import { fixedRules } from "./rule-text";

// A person tells Maestro how they run budgets, in their own words: typed, pasted, or said.
// The words are kept as they were. Claude turns them into lessons, updates a lesson the words clearly replace,
// and holds back anything that clashes with an earlier lesson or with their earlier words, for the person to settle.

export type GuidanceRow = typeof guidance.$inferSelect;

export const WORDS_MAX = 20_000;
// Earlier words Claude checks new words against.
const EARLIER_LIMIT = 40;

export type Clash = {
  // What clashes, in plain words: "On Dec 3 you said wait 5 days before turning off a new video ad set. Now you say 3."
  text: string;
  // The lesson Maestro would write if the new words win.
  proposed: string;
  // The saved lesson the new words clash with, if any. It is replaced when the new words win.
  lessonId: string | null;
  // null until the person picks. "new": the new words win. "old": keep what was there.
  resolved: "new" | "old" | null;
};

export type GuidanceResult = {
  reply: string;
  added: string[];
  updated: { from: string; to: string }[];
  clashes: Clash[];
  ruleIdeas: string[];
};

const outputSchema = z.object({
  reply: z.string(),
  add: z.array(z.string()),
  replace: z.array(z.object({ lessonId: z.string(), text: z.string() })),
  clashes: z.array(z.object({ text: z.string(), proposed: z.string(), lessonId: z.string().nullable() })),
  ruleIdeas: z.array(z.string()),
});

const systemFor = (rules: Rules) => `You help a Meta ads advisor take guidance from the person who runs the account.

The person wrote, pasted, or said NEW_WORDS: how they want budgets handled. It may be one line or pages of notes. You also get SAVED_LESSONS (what the advisor follows now, with ids), REMOVED_LESSONS (turned down on purpose), and EARLIER_WORDS (what people told the advisor before, with dates).

Turn NEW_WORDS into lessons the advisor can follow every morning:
- add: new lessons. One plain sentence each, at most 200 characters, the way a media buyer would say it. Start with what to do. Keep their numbers. Name ad sets and campaigns by their readable name. One idea per lesson. Skip chatter, examples, and anything a saved lesson already says.
- replace: a saved lesson the new words clearly change on purpose ("from now on", "instead", "I changed my mind", "forget what I said about"). Give the lesson id and the new text.
- clashes: anything in NEW_WORDS that goes against a saved lesson or EARLIER_WORDS without saying it is a change on purpose. Do not apply it. text says what clashes in plain words, with the date of the earlier words when there is one, e.g. "On Dec 3 you said to wait 5 days before turning off a new video ad set. Now you say 3 days." proposed is the lesson if the new words win. lessonId is the saved lesson it clashes with, or null.
- ruleIdeas: anything that needs a budget rule changed, since lessons can't break the rules below. One plain sentence each: what they asked for and which rule is in the way.
- reply: two or three short sentences back to the person: what you took from it, and what needs them, if anything. Plain words, no jargon.

Never write a lesson that asks the advisor to write to Meta or make changes itself. It only recommends. Do not bring back a removed lesson unless NEW_WORDS ask for it in so many words.

${fixedRules(rules)}`;

/** Saves the words first, then has Claude read them. The words stay saved even if that step fails. */
export async function tellMaestro(clientId: string, by: string, words: string, rules: Rules): Promise<GuidanceRow> {
  const db = getDb();
  const [row] = await db.insert(guidance).values({ clientId, by, words }).returning();

  try {
    const result = await readWords(clientId, row, rules);
    const [done] = await db.update(guidance).set({ result }).where(eq(guidance.id, row.id)).returning();
    return done;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const [failed] = await db.update(guidance).set({ error: message.slice(0, 1000) }).where(eq(guidance.id, row.id)).returning();
    return failed;
  }
}

async function readWords(clientId: string, row: GuidanceRow, rules: Rules): Promise<GuidanceResult> {
  const [saved, removed, earlier] = await Promise.all([
    activeLessons(clientId),
    removedLessons(clientId),
    listGuidance(clientId, EARLIER_LIMIT + 1),
  ]);
  const input = {
    NEW_WORDS: row.words,
    SAVED_LESSONS: saved.map((l) => ({ id: l.id, text: l.text })),
    REMOVED_LESSONS: removed.map((l) => l.text),
    EARLIER_WORDS: earlier
      .filter((g) => g.id !== row.id)
      .slice(0, EARLIER_LIMIT)
      .map((g) => ({ day: g.createdAt.toISOString().slice(0, 10), by: g.by, words: g.words.slice(0, 4000) })),
  };

  const message = await getClaude()
    .messages.stream({
      model: claudeModel(),
      max_tokens: 16000,
      output_config: { effort: "medium", format: zodOutputFormat(outputSchema) },
      system: systemFor(rules),
      messages: [{ role: "user", content: JSON.stringify(input) }],
    })
    .finalMessage();

  if (message.stop_reason === "refusal") throw new Error("Claude declined");
  const out = message.parsed_output;
  if (!out) throw new Error(`Claude's answer did not match the shape (stopped: ${message.stop_reason})`);

  const byId = new Map(saved.map((l) => [l.id, l]));
  const added: string[] = [];
  for (const text of out.add.map((t) => t.trim()).filter(Boolean).slice(0, 15)) {
    added.push((await addLesson(clientId, { text, source: "person", createdBy: row.by, guidanceIds: [row.id] })).text);
  }
  const updated: GuidanceResult["updated"] = [];
  for (const change of out.replace) {
    const lesson = byId.get(change.lessonId);
    const text = change.text.trim();
    if (!lesson || !text || text === lesson.text) continue;
    if (await editLesson(clientId, lesson.id, text, row.by)) updated.push({ from: lesson.text, to: text });
  }
  const clashes: Clash[] = out.clashes
    .filter((c) => c.text.trim() && c.proposed.trim())
    .map((c) => ({ text: c.text.trim(), proposed: c.proposed.trim(), lessonId: c.lessonId && byId.has(c.lessonId) ? c.lessonId : null, resolved: null }));
  const ruleIdeas = out.ruleIdeas.map((t) => t.trim()).filter(Boolean).slice(0, 5);

  // Shows up as "learned since the last brief", and rule ideas join the others on the Lessons page.
  if (added.length || updated.length || ruleIdeas.length) {
    await getDb()
      .insert(learnRuns)
      .values({
        clientId,
        trigger: "guidance",
        finishedAt: new Date(),
        asked: true,
        learned: [...added, ...updated.map((u) => u.to)],
        ruleIdeas,
      });
  }

  return { reply: out.reply.trim(), added, updated, clashes, ruleIdeas };
}

/** The person settles one clash. "new" writes the proposed lesson (replacing the one it clashed with); "old" keeps things as they are. */
export async function settleClash(clientId: string, id: string, index: number, choice: "new" | "old", by: string) {
  const db = getDb();
  const [row] = await db.select().from(guidance).where(and(eq(guidance.id, id), eq(guidance.clientId, clientId)));
  const result = row?.result as GuidanceResult | null;
  const clash = result?.clashes[index];
  if (!row || !result || !clash) return { ok: false as const, message: "That can't be found any more." };
  if (clash.resolved) return { ok: true as const };

  if (choice === "new") {
    const replaced = clash.lessonId ? await editLesson(clientId, clash.lessonId, clash.proposed, by) : false;
    if (!replaced) await addLesson(clientId, { text: clash.proposed, source: "person", createdBy: row.by, guidanceIds: [row.id] });
  }
  const clashes = result.clashes.map((c, i) => (i === index ? { ...c, resolved: choice } : c));
  await db.update(guidance).set({ result: { ...result, clashes } }).where(eq(guidance.id, id));
  return { ok: true as const };
}

export async function listGuidance(clientId: string, limit = 20) {
  return getDb().select().from(guidance).where(eq(guidance.clientId, clientId)).orderBy(desc(guidance.createdAt)).limit(limit);
}
