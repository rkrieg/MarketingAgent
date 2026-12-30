import { McpServer } from "@modelcontextprotocol/server";
import { changeLine, changesByIds, learnFromList } from "@/lib/learning/changes";
import { after } from "next/server";
import { z } from "zod";
import { addDays, dayIn } from "@/lib/brief/dates";
import { listBriefDays, loadDayCalls, type HistoryCall } from "@/lib/brief/history";
import { readableName } from "@/lib/brief/names";
import { ruleInfo, ruleKeys, showRule } from "@/lib/brief/rules";
import { loadRules, ruleClientId } from "@/lib/brief/rule-store";
import type { Brief, Checks, Kpi } from "@/lib/brief/schema";
import { accountTimezone, briefById } from "@/lib/brief/store";
import {
  callLine,
  feedbackByIds,
  feedbackForDay,
  feedbackSince,
  findCall,
  saveNote,
  saveVote,
  voterLabel,
  type FeedbackRow,
  type Voter,
} from "@/lib/learning/feedback";
import { learnSoon, recentRuleIdeas } from "@/lib/learning/learn";
import { activeLessons } from "@/lib/learning/lessons";

// The Maestro connector for Claude: read the brief, read what Maestro learned, and give feedback by talking.
// One server per request (stateless). The person comes from their key, checked in the route.

export type ConnectorUser = { id: string; email: string; role: string };

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
  .describe("Brief date as YYYY-MM-DD, the day it ran. Leave out for the latest brief.");

const instructions = `Maestro is the daily Meta ads advisor for this account. Every morning (11am Los Angeles time) it writes a brief: account numbers, campaigns, ad sets, and budget calls (raise, trim, turn off), each with why and what should happen. It only recommends. It never changes anything in Meta.

- get_brief reads a brief: the latest, or one day.
- get_lessons shows what Maestro has learned from feedback and from the account's best people's budget changes in Meta, the budget rules it must follow, and recent feedback.
- give_feedback saves the person's feedback, either on one call or as a general note. Maestro learns from it about a minute later and uses it in every brief after that.

When the person agrees or disagrees with a Maestro call, or says how they want budgets handled from now on, save it with give_feedback in their own words, then say it was saved. Save only what the person says or clearly agrees to, never your own opinion. If it's unclear whether they want it saved, ask first.

Lessons can make Maestro more careful inside the budget rules but can't break them. Feedback that goes against a rule shows up as a rule idea for an admin to decide on the Rules page.`;

const text = (value: unknown) => ({ content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value) }] });
const problem = (message: string) => ({ ...text(message), isError: true });

const kpi = (k: Kpi) => ({ spend: k.spend, leads: k.leads, cpl: k.cpl, revenue: k.revenue, rpl: k.rpl, roas: k.roas });
const pct = (value: number | null) => (value === null ? null : `${Math.round(value * 1000) / 10}%`);

// Where each budget stands against the rules, so Claude doesn't have to guess.
const budgetChecks = (c: Checks | null) =>
  c
    ? {
        lastBudgetChange: c.lastBudgetChange,
        inCooldown: !c.cooldownClear,
        raiseCandidate: c.raiseCandidate,
        raiseBlockedBy: c.raiseBlockedBy,
        trimCandidate: c.trimCandidate,
        trimBlockedBy: c.trimBlockedBy,
        cplVsAccount7: c.cplVsAccount7,
        cplVsAccount14: c.cplVsAccount14,
      }
    : null;

const rating = (row: FeedbackRow) => (row.verdict === "up" ? "👍" : row.verdict === "down" ? "👎" : null);

function callsOut(brief: Brief, calls: HistoryCall[], votes: FeedbackRow[]) {
  const campaignIds = new Set(brief.campaigns.map((c) => c.id));
  return calls.map((call) => ({
    callId: call.targetId,
    call: callLine(call.name, call.rec.action, call.rec.budgetFrom, call.rec.budgetTo),
    level: campaignIds.has(call.targetId) ? "campaign" : "ad set",
    fullName: call.name,
    why: call.rec.reason,
    whatShouldHappen: call.rec.expect ?? null,
    firstMadeOn: call.firstDay,
    // done, not_done, changed, off, or waiting (no later brief has checked yet)
    wasItDone: call.outcome.state,
    feedback: votes
      .filter((v) => v.targetId === call.targetId)
      .map((v) => ({ by: voterLabel(v), rating: rating(v), note: v.note })),
  }));
}

function briefOut(brief: Brief, briefDay: string, calls: HistoryCall[], votes: FeedbackRow[], appUrl: string | null) {
  return {
    day: briefDay,
    dataThrough: brief.asOf,
    status: brief.status,
    link: appUrl ? `${appUrl}/app?date=${briefDay}` : null,
    howToRead:
      "Money is in dollars. Spend, leads, CPL, revenue, RPL and ROAS come from the Periscope sheet. Budgets, status, learning stage, hook rate and hold rate come from Meta. Revenue, RPL and ROAS windows end two days earlier than spend and leads, because revenue lags. budgetChecks shows where each budget stands against budgetRules: inCooldown means its budget changed too recently to change again; a trim candidate has cost per lead above the account (cplVsAccount over 1) in both windows; raiseBlockedBy and trimBlockedBy list what stopped a candidate. Only campaigns or ad sets that own their budget have budgetChecks. When you disagree with a call, say whether it's against a rule or a different judgment.",
    budgetRules: brief.rules ? ruleKeys.map((key) => ({ rule: ruleInfo[key].label, value: showRule(key, brief.rules![key]) })) : null,
    keyPoints: brief.bullets,
    issues: brief.blockers.map((b) => ({ severity: b.severity, text: b.text })),
    calls: callsOut(brief, calls, votes),
    learnedSinceLastBrief: brief.learned ?? [],
    feedbackTheRulesBlock: brief.ruleIdeas ?? [],
    windows: brief.windows,
    account: brief.accountKpis?.rows.map((r) => ({ window: r.window, segment: r.segment, ...kpi(r.kpi) })) ?? null,
    campaigns: brief.campaigns.map((c) => ({
      name: c.name,
      status: c.status,
      dailyBudget: c.dailyBudget,
      buyBeforeYouSell: c.bbys,
      last7: kpi(c.d7),
      last14: kpi(c.d14),
      roasVsAccount: c.roasVsAccount,
      budgetChecks: budgetChecks(c.checks),
    })),
    adSets: brief.adSetsAndCreatives.groups.map((g) => ({
      campaign: g.campaignName,
      adSets: g.adSets.map((a) => ({
        name: readableName(a.name),
        status: a.status,
        learningStage: a.learningStage,
        dailyBudget: a.dailyBudget,
        budgetSetOn: a.budgetOwner,
        ageDays: a.ageDays,
        isNew: a.isNew,
        last7: kpi(a.d7),
        last14: kpi(a.d14),
        hookRate: pct(a.hookRate),
        holdRate: pct(a.holdRate),
        budgetChecks: budgetChecks(a.checks),
      })),
    })),
    newCreatives: brief.adSetsAndCreatives.newCreatives.map((c) => ({
      name: c.name,
      adSet: c.adSetName ? readableName(c.adSetName) : null,
      status: c.status,
      createdOn: c.createdOn,
      spend: c.spend,
      leads: c.leads,
      cpl: c.cpl,
      hookRate: pct(c.hookRate),
      holdRate: pct(c.holdRate),
      disapproval: c.disapproval,
    })),
  };
}

async function loadBrief(date: string | undefined) {
  const days = await listBriefDays();
  if (days.length === 0) return { error: "There is no brief yet. Maestro saves one every morning." } as const;
  const chosen = date ? days.find((d) => d.day === date) : days[0];
  if (!chosen) {
    const recent = days.slice(0, 10).map((d) => d.day).join(", ");
    return { error: `There is no brief for ${date}. Recent briefs: ${recent}.` } as const;
  }
  const [row, dayCalls] = await Promise.all([briefById(chosen.id), loadDayCalls(chosen.day)]);
  if (!row?.brief) return { error: `The brief for ${chosen.day} was saved in an older format and can't be read.` } as const;
  return { id: chosen.id, day: chosen.day, clientId: row.clientId, brief: row.brief, calls: dayCalls.calls } as const;
}

// Matches what the person said to one call: the callId, or part of the name.
function matchCall(calls: HistoryCall[], wanted: string) {
  const exact = calls.filter((c) => c.targetId === wanted.trim());
  if (exact.length) return exact;
  const needle = wanted.trim().toLowerCase();
  return calls.filter((c) => c.name.toLowerCase().includes(needle) || readableName(c.name).toLowerCase().includes(needle));
}

export function buildServer(user: ConnectorUser, appUrl: string | null) {
  const server = new McpServer({ name: "maestro", title: "Maestro", version: "1.0.0" }, { instructions });
  const voter: Voter = { id: user.email, name: user.email, source: "claude" };

  server.registerTool(
    "get_brief",
    {
      title: "Get a Maestro brief",
      description:
        "Reads Maestro's daily brief: key points, issues, every budget call with why and what should happen (and whether it was done), feedback on each call, account, campaign and ad set numbers, and new creatives. The latest brief unless a date is given.",
      inputSchema: z.object({ date: day.optional() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ date }) => {
      const loaded = await loadBrief(date);
      if ("error" in loaded) return problem(loaded.error ?? "Not found.");
      const votes = await feedbackForDay(loaded.clientId, loaded.day);
      return text(briefOut(loaded.brief, loaded.day, loaded.calls, votes, appUrl));
    },
  );

  server.registerTool(
    "get_lessons",
    {
      title: "Get what Maestro learned",
      description:
        "Shows the lessons Maestro follows (learned from feedback, learned from budget changes in Meta by the people it learns from, or written by admins) and what each came from, who it learns from in Meta, feedback the budget rules stop it from following, the budget rules themselves, and feedback from the last 14 days.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const clientId = await ruleClientId();
      if (!clientId) return problem("Lessons start after the first daily brief.");
      const timezone = (await accountTimezone(clientId)) ?? "America/Los_Angeles";
      const [lessons, ideas, rules, recent] = await Promise.all([
        activeLessons(clientId),
        recentRuleIdeas(clientId),
        loadRules(clientId),
        feedbackSince(clientId, addDays(dayIn(timezone), -14), 50),
      ]);
      const sources = new Map((await feedbackByIds([...new Set(lessons.flatMap((l) => l.feedbackIds))])).map((r) => [r.id, r]));
      const changes = new Map((await changesByIds([...new Set(lessons.flatMap((l) => l.changeIds))])).map((r) => [r.id, r]));
      const { names: learnsFrom } = await learnFromList(clientId);
      return text({
        lessons: lessons.map((l) => ({
          lesson: l.text,
          by: l.source === "maestro" ? (l.changeIds.length ? "Maestro, from changes in Meta" : "Maestro, from feedback") : l.createdBy,
          since: l.createdAt.toISOString().slice(0, 10),
          cameFrom: l.feedbackIds.flatMap((id) => {
            const row = sources.get(id);
            return row ? [{ day: row.day, call: callLine(row.targetName, row.action, row.budgetFrom, row.budgetTo), rating: rating(row), note: row.note, by: voterLabel(row) }] : [];
          }),
          changesInMeta: l.changeIds.flatMap((id) => {
            const row = changes.get(id);
            return row ? [{ day: row.day, change: changeLine(row), by: row.actor }] : [];
          }),
        })),
        learnsFromMetaChangesBy: learnsFrom,
        feedbackTheRulesBlock: ideas,
        budgetRules: ruleKeys.map((key) => ({ rule: ruleInfo[key].label, value: showRule(key, rules[key]) })),
        recentFeedback: recent.map((row) => ({
          day: row.day,
          call: callLine(row.targetName, row.action, row.budgetFrom, row.budgetTo),
          rating: rating(row),
          note: row.note,
          by: voterLabel(row),
        })),
        howItWorks:
          "Maestro learns from new feedback about a minute after it comes in, and again before each morning brief. Each morning it also reads the budget and on/off changes made in Meta, and learns habits from the people in learnsFromMetaChangesBy only. Lessons steer every brief after that. They can't break the budget rules: feedback or habits that would show up in feedbackTheRulesBlock until an admin changes the rule.",
        lessonsPage: appUrl ? `${appUrl}/app/lessons` : null,
        rulesPage: appUrl ? `${appUrl}/app/rules` : null,
      });
    },
  );

  server.registerTool(
    "give_feedback",
    {
      title: "Give Maestro feedback",
      description:
        "Saves the person's feedback for Maestro to learn from. Either on one call from a brief (give call and rating, plus a note saying why), or a general note about how budgets should be handled (give only note). A new rating on the same call replaces their old one.",
      inputSchema: z.object({
        call: z
          .string()
          .max(300)
          .optional()
          .describe("The callId from get_brief, or the ad set or campaign name. Leave out for a general note."),
        rating: z.enum(["good", "wrong"]).optional().describe("Whether the call was right. Needed with call."),
        note: z
          .string()
          .max(2000)
          .optional()
          .describe("Why, in the person's own words. Needed for a general note."),
        date: day.optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ call, rating: given, note, date }) => {
      const words = note?.trim() || null;

      if (!call?.trim()) {
        if (!words) return problem("Say what the feedback is: give a note, or a call and a rating.");
        const clientId = await ruleClientId();
        if (!clientId) return problem("Feedback can be given after the first daily brief.");
        const timezone = (await accountTimezone(clientId)) ?? "America/Los_Angeles";
        await saveNote(clientId, dayIn(timezone), voter, words);
        after(() => learnSoon(clientId));
        return text(
          "Saved as a general note. Maestro learns from it in about a minute; call get_lessons after that to see what it learned. If it goes against a budget rule, it shows up as a rule idea instead of a lesson.",
        );
      }

      if (!given) return problem("Say whether the call was good or wrong.");
      const loaded = await loadBrief(date);
      if ("error" in loaded) return problem(loaded.error ?? "Not found.");
      if (loaded.calls.length === 0) return problem(`The ${loaded.day} brief made no budget calls. Save this as a general note instead.`);
      const matches = matchCall(loaded.calls, call);
      const list = (calls: HistoryCall[]) =>
        calls.map((c) => `${callLine(c.name, c.rec.action, c.rec.budgetFrom, c.rec.budgetTo)} (callId ${c.targetId})`).join("; ");
      if (matches.length === 0) return problem(`No call in the ${loaded.day} brief matches "${call}". Its calls: ${list(loaded.calls)}.`);
      if (matches.length > 1) return problem(`"${call}" matches more than one call. Pick one: ${list(matches)}.`);

      const found = await findCall(loaded.id, matches[0].targetId);
      if (!found) return problem("That call can't be found any more.");
      await saveVote(found, voter, given === "good" ? "up" : "down", words);
      after(() => learnSoon(found.clientId));
      const line = callLine(found.name, found.rec.action, found.rec.budgetFrom, found.rec.budgetTo);
      return text(
        `Saved ${given === "good" ? "👍" : "👎"} on "${line}" from the ${loaded.day} brief${words ? ", with the note" : ""}. Maestro learns from it in about a minute${
          words || given === "good" ? "" : ". Without a reason, it only learns not to repeat this exact call"
        }. Call get_lessons after that to see what it learned.`,
      );
    },
  );

  return server;
}
