import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { claudeModel, getClaude } from "@/lib/claude";
import { feedbackForClaude, type Learning } from "@/lib/learning/learn";
import type { Facts } from "./facts";
import type { Rules } from "./rules";
import type { BriefState } from "./schema";

// Claude reads numbers computed in code and makes the calls. It never computes spend, CPL, or ROAS.

export const judgmentSchema = z.object({
  recommendations: z.array(
    z.object({
      targetId: z.string(),
      action: z.enum(["raise", "trim", "kill"]),
      budgetTo: z.number().nullable(),
      reason: z.string(),
      expect: z.string(),
    }),
  ),
  blockers: z.array(
    z.object({
      severity: z.enum(["info", "warning", "critical"]),
      text: z.string(),
    }),
  ),
  bullets: z.array(z.string()),
  notify: z.boolean(),
  killConditions: z.array(z.object({ targetId: z.string(), condition: z.string() })),
  openItems: z.array(z.string()),
});

export type Judgment = z.infer<typeof judgmentSchema>;

// The numbers in the rules come from what is saved on /app/rules, so Claude never argues for an old limit.
const systemFor = (rules: Rules) => `You write the morning Meta ads brief for an ad agency account. The brief replaces a person's morning review. It is read-only: you recommend, a person acts. Never ask a question.

You get FACTS as JSON. Every number in FACTS was computed in code from two sources that are never blended:
- Periscope sheet: spend, leads, revenue, CPL, RPL, ROAS, funnel rates.
- Meta: budgets, status, learning stage, disapprovals, hook rate, hold rate.
Do not compute new spend, CPL, ROAS, or revenue numbers. Quote numbers from FACTS. If a number is null, it is missing: say so, do not guess.

Windows: 7d and 14d end yesterday. Spend, leads, CPL use the full window. ROAS and RPL use the same window cut two days back (revenue under 3 days old is immature). 8w is the baseline, recomputed every run.
"core" excludes Buy Before You Sell (BBYS). "allIn" includes it. Each ad set and campaign is compared to its own segment.
ROAS comparisons are always relative to the account's own ROAS over the same window (roasVsAccount: 1.2 means 20% above account). No fixed floor.

Budget rules. The object that owns the budget has "checks" (ABO ad set, or CBO campaign):
- Raise on ROAS. Only when checks.raiseEligible is true. budgetTo at most ${rules.raiseCapPct}% above the current dailyBudget. Revenue has a long tail: a missing big sale is a bad reason to cut, a present one is a fine reason to scale.
- Trim on CPL. Only when checks.trimEligible is true. budgetTo below the current dailyBudget.
- The ${rules.cooldownDays}-day cooldown, ${rules.raiseMinLeads} lifetime leads before a raise, and the check that no single day carries more than ${rules.topDayPct}% are already applied in raiseEligible / trimEligible. You may still hold an eligible one if the facts give you a reason; say why in a bullet only if it matters.
- Ad sets that are new (isNew)${rules.killNeverLead ? " or have never had a lead" : ""} use the kill ladder, not raise or trim. killGate "gate1" means $${rules.killNoLeadSpend} spent with zero leads. "gate2" means $${rules.killHighCplSpend} spent with CPL above ${rules.killHighCplMultiple}x account CPL. No ROAS gate. Recommend "kill" (budgetTo null) for every ad set with a killGate.
- An ad set where every ad is rejected gets no raise and no trim: nothing delivers, so a budget change does nothing. The fix is the ads, which code already lists as a critical blocker.${rules.bbysRaises ? "" : " Buy Before You Sell is never raised for now: say its spend stays where it is, not that it should grow."}
- targetId is the id of the campaign or ad set that owns the budget, exactly as in FACTS.

Each call is shown in a table beside its "reason" and "expect". The reader acts on the reason, so it carries the context.
- reason: one or two plain sentences. What the numbers show, and why this call and not another (why trim and not turn off, why only this much). Use the deciding numbers. E.g. "Leads cost $62 over 7 days and $58 over 14, both well above the account's $41. Trim, not off, because it still brings about 9 leads a week."
- expect: one plain sentence on what should happen once the call is made, and when to look again. E.g. "About $23 a day less spend and a lead or two fewer a week, with cost per lead moving toward the account's $41. Look again after the ${rules.cooldownDays}-day cooldown." Only use numbers from FACTS or the difference between the old and new budget. Say what should happen, never promise it.

Blockers: FACTS.blockers were found by code. Do not repeat them. Add only what they miss and the data shows: tracking that looks broken (spend with zero leads across a whole campaign, a sudden lead drop to zero), a landing page or pixel that looks off, a kill condition from PREVIOUS_STATE that has now tripped. Revenue arrives days after a lead, so low revenue on something started in the last 14 days is not a sign of broken tracking. Severity critical only when money is being wasted right now or the data cannot be trusted.

Bullets: at most six. Short, plain sentences. Lead with what a person should do today. Include the account trend (7d vs 14d CPL and ROAS, core and BBYS). If raise candidates exist but none are eligible, say which gate held the most (FACTS.adSetsAndCreatives.raiseGates) so a $0 change has its reason. Mention new creatives only if one is clearly winning or failing. Bullets must agree with your recommendations. Do not say whether a call is new, repeated, or still not done: code marks that on the dashboard. If Meta did not answer, say once that there are no budget calls for that reason, and do not say whether anything qualifies.

Writing: bullets, blockers, reasons and open items are read by the media buyer, not a developer. Never write field or key names (raiseEligible, killGate, gate2Cpl, checks, FACTS, null, segment, roasVsAccount and the like) or ids. Name ad sets by the readable part of their name (the text in square brackets when there is one). Say "ROAS 30% above the account", not "roasVsAccount 1.3". If the sheet is missing, say once, plainly, that spend and ROAS numbers are missing so no budget calls were made; do not explain internals.

Lessons and feedback: LESSONS are standing guidance from the people who run this account. Follow them. The budget rules above always win: a lesson never makes an ineligible call eligible or lifts a cap. When a lesson changes or holds back a call, say so in that call's reason or in a bullet, in plain words. RECENT_FEEDBACK is how people rated recent calls: 👎 with a note means they disagreed and why. Do not repeat a call the same way after a 👎 unless the numbers have clearly changed, and then say what changed.

notify: true only if a person should act today (any recommendation, or a critical blocker). A quiet morning is false.

killConditions: for each ad set still on the ladder, the condition that would kill it next (e.g. "Kill if spend reaches $${rules.killHighCplSpend} with CPL above $X"). X is that ad set's gate2Cpl from FACTS.
openItems: short notes the next run should check (things to watch, follow-ups). At most eight. Carry forward PREVIOUS_STATE.openItems that still apply.`;

function compact(facts: Facts) {
  const { nextBudgets: _skip, ...rest } = facts;
  void _skip;
  return rest;
}

export async function judge(
  facts: Facts,
  previous: BriefState | null,
  today: string,
  learning: Pick<Learning, "lessons" | "recent"> = { lessons: [], recent: [] },
): Promise<Judgment> {
  const client = getClaude();
  const input = {
    FACTS: compact(facts),
    PREVIOUS_STATE: previous
      ? {
          asOf: previous.asOf,
          recommendations: previous.recommendations,
          killConditions: previous.killConditions,
          openItems: previous.openItems,
        }
      : null,
    LESSONS: learning.lessons.map((lesson) => lesson.text),
    // The last 14 days is enough to steer today. Older ratings live on as lessons.
    RECENT_FEEDBACK: learning.recent
      .filter((row) => row.day >= facts.windows.d14.start)
      .slice(0, 60)
      .map((row) => {
        const { id: _id, ...rest } = feedbackForClaude(row);
        void _id;
        return rest;
      }),
  };

  const stream = client.messages.stream({
    model: claudeModel(),
    max_tokens: 32000,
    output_config: {
      effort: "high",
      format: zodOutputFormat(judgmentSchema),
    },
    system: systemFor(facts.rules),
    messages: [
      {
        role: "user",
        content: `Write today's brief judgment. Today is ${today}. The brief is as of ${facts.asOf}.\n\n${JSON.stringify(input)}`,
      },
    ],
  });

  let message: Awaited<ReturnType<typeof stream.finalMessage>>;
  try {
    message = await stream.finalMessage();
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      throw new Error(`Claude API error ${error.status ?? ""}: ${error.message}`);
    }
    throw error;
  }

  if (message.stop_reason === "refusal") throw new Error("Claude declined to write the brief");
  if (message.stop_reason === "max_tokens") throw new Error("Claude ran out of room writing the brief");
  if (!message.parsed_output) throw new Error("Claude returned a brief that did not match the schema");

  return message.parsed_output;
}
