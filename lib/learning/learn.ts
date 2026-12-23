import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { claudeModel, getClaude } from "@/lib/claude";
import { addDays } from "@/lib/brief/dates";
import type { Rules } from "@/lib/brief/rules";
import { callLine, feedbackChangedAfter, feedbackSince, type FeedbackRow } from "./feedback";
import { ACTIVE_LESSON_LIMIT, activeLessons, addLesson, removedLessons, type Lesson } from "./lessons";

// Each morning, before the brief is written, Maestro reads the 👍 / 👎 people gave and turns repeated
// or clearly general corrections into lessons. The brief then follows the lessons and sees recent feedback.

const fromRatings = z.object({
  text: z.string(),
  feedbackIds: z.array(z.string()),
});

const learnSchema = z.object({
  add: z.array(fromRatings),
  needsRuleChange: z.array(fromRatings),
});

// Code applies these whatever a lesson says. Feedback against them is shown to people, not saved as a lesson.
const fixedRules = (rules: Rules) => `Rules that code always applies, whatever a lesson says:
- Turn off: an ad set in its first ${rules.newAdSetDays} days${rules.killNeverLead ? ", or one that never had a lead," : ""} is always turned off once it spends $${rules.killNoLeadSpend} with zero leads, or $${rules.killHighCplSpend} with cost per lead above ${rules.killHighCplMultiple}x the account. Nothing else is turned off.
- Raise: only after ${rules.raiseMinLeads} lifetime leads, ${rules.cooldownDays} days after the last budget change, by at most ${rules.raiseCapPct}%, and when no single day makes up more than ${rules.topDayPct}% of the result.${rules.bbysRaises ? "" : " Buy Before You Sell is never raised."}
- Trim: only when cost per lead is above the account over both 7 and 14 days, and ${rules.cooldownDays} days after the last budget change.
- No raise or trim on an ad set whose ads are all rejected.
A lesson can make the advisor more careful inside these rules: hold back a raise or trim it was allowed to make, pick a smaller change, or word a call differently. A lesson cannot stop a turn-off the rules require, and cannot make a raise or trim happen that the rules block.`;

const systemFor = (rules: Rules) => `You help a Meta ads advisor learn from the people who run the account.

Each morning the advisor recommends budget calls (raise, trim, turn off). People rate each call 👍 or 👎, sometimes with a note saying what is wrong. You get those ratings, the lessons already saved, and lessons a person removed.

Write a new lesson only when the feedback shows something that should change future calls:
- a note that states a preference or a fact that applies beyond that one day ("BBYS always lags a week, don't trim it on 7-day numbers"), or
- the same kind of call on the same ad set, campaign, or kind of ad set got 👎 two or more times.
A single 👎 without a note is not a lesson. 👍 alone is not a lesson.

Do not write a lesson that:
- says the same thing as a saved lesson, or as one a person removed (a removed lesson was turned down on purpose),
- asks the advisor to write to Meta or to make changes itself. It only recommends,
- goes against the rules below. Put that in needsRuleChange instead.

${fixedRules(rules)}

needsRuleChange: feedback, from a clear note or the same 👎 twice, that the rules above stop the advisor from following. One plain sentence each, at most 220 characters: what people asked for and which rule is in the way, e.g. "Renny asked to wait 5 days before turning off a new video ad set, but the turn-off rule has no waiting time." Leave out anything already said by a saved or removed lesson. At most 2. Usually empty.

Each lesson is one plain sentence a media buyer would write, at most 200 characters. Start with what to do. Name ad sets and campaigns by their readable name, never by id. No field names or jargon. Add at most 3 lessons. feedbackIds are the ids of the ratings each one comes from. Most mornings add nothing: return empty lists.`;

/** What the brief and the learning step see of one rating. */
export const feedbackForClaude = (row: FeedbackRow) => ({
  id: row.id,
  day: row.day,
  call: callLine(row.targetName, row.action, row.budgetFrom, row.budgetTo),
  reasonGiven: row.reason,
  rating: row.verdict === "up" ? "👍" : "👎",
  note: row.note,
  by: row.voterName,
});

export type Learning = {
  lessons: Lesson[];
  recent: FeedbackRow[];
  learned: string[];
  // Feedback the fixed rules stop Maestro from following. Shown to people, never saved as a lesson.
  ruleIdeas: string[];
  error: string | null;
};

/**
 * Reads feedback from the last 30 days. When any was given since the last run, asks Claude for new lessons and saves them.
 * Never throws: the brief goes out without learning rather than not at all.
 */
export async function learnFromFeedback(
  clientId: string,
  today: string,
  lastRanAt: Date | null,
  rules: Rules,
): Promise<Learning> {
  let lessons: Lesson[] = [];
  let recent: FeedbackRow[] = [];
  try {
    [lessons, recent] = await Promise.all([activeLessons(clientId), feedbackSince(clientId, addDays(today, -30))]);
    const fresh = lastRanAt ? await feedbackChangedAfter(clientId, lastRanAt) : new Set(recent.map((r) => r.id));
    if (fresh.size === 0 || recent.length === 0 || lessons.length >= ACTIVE_LESSON_LIMIT) {
      return { lessons, recent, learned: [], ruleIdeas: [], error: null };
    }

    const removed = await removedLessons(clientId);
    const input = {
      RATINGS: recent.map(feedbackForClaude),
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

    // Anything not tied to a real rating is dropped.
    const known = new Set(recent.map((r) => r.id));
    const grounded = (items: z.infer<typeof fromRatings>[]) =>
      items
        .map((l) => ({ text: l.text.trim(), feedbackIds: l.feedbackIds.filter((id) => known.has(id)) }))
        .filter((l) => l.text.length > 0 && l.feedbackIds.length > 0);
    const room = ACTIVE_LESSON_LIMIT - lessons.length;
    const picks = grounded(message.parsed_output.add).slice(0, Math.min(3, room));
    // Only new ratings raise a rule question, so the same one is not repeated every morning.
    const ruleIdeas = grounded(message.parsed_output.needsRuleChange)
      .filter((idea) => idea.feedbackIds.some((id) => fresh.has(id)))
      .slice(0, 2)
      .map((idea) => idea.text);

    const added: Lesson[] = [];
    for (const pick of picks) {
      added.push(await addLesson(clientId, { ...pick, source: "maestro", createdBy: "Maestro" }));
    }
    return { lessons: [...lessons, ...added], recent, learned: added.map((l) => l.text), ruleIdeas, error: null };
  } catch (error) {
    const message =
      error instanceof Anthropic.APIError
        ? `Claude API error ${error.status ?? ""}: ${error.message}`
        : error instanceof Error
          ? error.message
          : String(error);
    return { lessons, recent, learned: [], ruleIdeas: [], error: message };
  }
}
