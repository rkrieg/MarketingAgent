import { readMetaAccount, readMetaSnapshot, type MetaAccount, type MetaSnapshot } from "@/lib/meta/snapshot";
import { readPeriscope } from "@/lib/periscope/client";
import type { PeriscopeData } from "@/lib/periscope/parse";
import { syncMetaChanges } from "@/lib/learning/changes";
import { learningForBrief } from "@/lib/learning/learn";
import { notifySlack, slackButtonsOn } from "@/lib/slack/notify";
import { briefWindows, dayIn } from "./dates";
import { buildFacts, money, type Facts } from "./facts";
import { readableName } from "./names";
import { judge, type Judgment } from "./judge";
import { loadRules } from "./rule-store";
import { briefSchema, type Blocker, type Brief, type BriefState, type Recommendation } from "./schema";
import { ensureClient, lastRanAt, loadState, markNotified, saveBrief, saveState } from "./store";

const FALLBACK_TIMEZONE = "America/Los_Angeles";

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

type Target = {
  id: string;
  level: "campaign" | "adset";
  name: string;
  dailyBudget: number | null;
  assign: (rec: Recommendation) => void;
  raiseEligible: boolean;
  trimEligible: boolean;
  killable: boolean;
};

// Claude's calls only stand if the rules allow them. Kill ladder hits are added even if Claude skipped one.
export function applyJudgment(facts: Facts, judgment: Judgment, previous: BriefState | null = null) {
  const { rules } = facts;
  const targets = new Map<string, Target>();
  for (const c of facts.campaigns) {
    targets.set(c.id, {
      id: c.id,
      level: "campaign",
      name: c.name,
      dailyBudget: c.dailyBudget,
      assign: (rec) => (c.recommendation = rec),
      raiseEligible: c.checks?.raiseEligible ?? false,
      trimEligible: c.checks?.trimEligible ?? false,
      killable: false,
    });
  }
  for (const group of facts.adSetsAndCreatives.groups) {
    for (const a of group.adSets) {
      targets.set(a.id, {
        id: a.id,
        level: "adset",
        name: a.name,
        dailyBudget: a.dailyBudget,
        assign: (rec) => (a.recommendation = rec),
        raiseEligible: a.checks?.raiseEligible ?? false,
        trimEligible: a.checks?.trimEligible ?? false,
        killable: a.killGate !== null,
      });
    }
  }

  const made: BriefState["recommendations"] = [];
  const dropped: string[] = [];
  const used = new Set<string>();

  // Same call as the last brief and the budget has not moved: carry the day it was first made.
  const earlier = new Map((previous?.recommendations ?? []).map((r) => [r.targetId, r]));
  const firstAsOf = (target: Target, rec: Recommendation) => {
    const before = earlier.get(target.id);
    const same = before && before.action === rec.action && before.budgetFrom === rec.budgetFrom;
    return same ? (before.firstAsOf ?? previous!.asOf) : facts.asOf;
  };

  const accept = (target: Target, call: Recommendation) => {
    const rec = { ...call, firstAsOf: firstAsOf(target, call) };
    target.assign(rec);
    used.add(target.id);
    made.push({
      targetId: target.id,
      level: target.level,
      name: target.name,
      action: rec.action,
      budgetFrom: rec.budgetFrom,
      budgetTo: rec.budgetTo,
      firstAsOf: rec.firstAsOf,
    });
  };

  for (const rec of judgment.recommendations) {
    const target = targets.get(rec.targetId);
    if (!target || used.has(rec.targetId)) {
      dropped.push(`${rec.action} ${rec.targetId}: unknown or duplicate target`);
      continue;
    }

    if (rec.action === "kill") {
      if (!target.killable) {
        dropped.push(`kill ${target.name}: not on a kill gate`);
        continue;
      }
      accept(target, { action: "kill", budgetFrom: target.dailyBudget, budgetTo: null, reason: rec.reason, expect: rec.expect });
      continue;
    }

    const from = target.dailyBudget;
    if (!from || rec.budgetTo === null) {
      dropped.push(`${rec.action} ${target.name}: no daily budget to change`);
      continue;
    }

    if (rec.action === "raise") {
      if (!target.raiseEligible) {
        dropped.push(`raise ${target.name}: not eligible`);
        continue;
      }
      const to = Math.floor(Math.min(rec.budgetTo, (from * (100 + rules.raiseCapPct)) / 100));
      if (to <= from) {
        dropped.push(`raise ${target.name}: budgetTo not above current`);
        continue;
      }
      accept(target, { action: "raise", budgetFrom: from, budgetTo: to, reason: rec.reason, expect: rec.expect });
      continue;
    }

    if (!target.trimEligible) {
      dropped.push(`trim ${target.name}: not eligible`);
      continue;
    }
    const to = Math.floor(rec.budgetTo);
    if (to <= 0 || to >= from) {
      dropped.push(`trim ${target.name}: budgetTo not below current`);
      continue;
    }
    accept(target, { action: "trim", budgetFrom: from, budgetTo: to, reason: rec.reason, expect: rec.expect });
  }

  for (const group of facts.adSetsAndCreatives.groups) {
    for (const a of group.adSets) {
      if (!a.killGate || used.has(a.id)) continue;
      const target = targets.get(a.id)!;
      accept(target, {
        action: "kill",
        budgetFrom: a.dailyBudget,
        budgetTo: null,
        reason:
          a.killGate === "gate1"
            ? `Spent over ${money(rules.killNoLeadSpend)} with no leads.`
            : `Spent over ${money(rules.killHighCplSpend)} with leads costing more than ${rules.killHighCplMultiple}x the account average.`,
        expect: a.dailyBudget
          ? `Stops about ${money(a.dailyBudget)} a day going to an ad set that is not paying off.`
          : "Stops spend going to an ad set that is not paying off.",
      });
    }
  }

  return { made, dropped };
}

export type RunResult = {
  ok: boolean;
  briefId: string;
  status: Brief["status"];
  notify: boolean;
  slack: "sent" | "skipped" | "not configured" | `failed: ${string}`;
  recommendations: number;
  blockers: number;
  dropped: string[];
};

export async function runBrief(
  options: { appUrl?: string; readSheet?: () => Promise<PeriscopeData> } = {},
): Promise<RunResult> {
  const sourceErrors: Blocker[] = [];

  let account: MetaAccount;
  try {
    account = await readMetaAccount();
  } catch (error) {
    sourceErrors.push({ severity: "critical", text: `Meta did not answer: ${errorText(error)}` });
    account = {
      id: process.env.META_AD_ACCOUNT_ID?.trim().replace(/^act_/, "") ?? "unknown",
      name: null,
      timezone: FALLBACK_TIMEZONE,
      currency: null,
    };
  }

  const client = await ensureClient(account.name);
  const previous = await loadState(client.id);
  const rules = await loadRules(client.id);
  const today = dayIn(account.timezone);
  const windows = briefWindows(today);

  const metaUp = sourceErrors.length === 0;
  const [sheetResult, metaResult] = await Promise.allSettled([
    (options.readSheet ?? readPeriscope)(),
    metaUp ? readMetaSnapshot(windows) : Promise.reject(new Error("skipped")),
  ]);

  let periscope: PeriscopeData | null = null;
  if (sheetResult.status === "fulfilled") periscope = sheetResult.value;
  else {
    sourceErrors.push({
      severity: "critical",
      text: `The Periscope sheet could not be read: ${errorText(sheetResult.reason)}`,
    });
  }

  let meta: MetaSnapshot | null = null;
  if (metaResult.status === "fulfilled") meta = metaResult.value;
  else if (metaUp) {
    sourceErrors.push({ severity: "critical", text: `Meta did not answer: ${errorText(metaResult.reason)}` });
  }

  // Meta's change history: who changed a budget or turned something on or off. Needs the sheet for that day's numbers.
  if (periscope && meta) {
    try {
      await syncMetaChanges(client.id, account.timezone, periscope);
    } catch (error) {
      sourceErrors.push({ severity: "info", text: `Maestro could not read the change history in Meta: ${errorText(error)}` });
    }
  }

  // Feedback is learned a minute after it comes in. This catches anything left, learns from new Meta changes,
  // and gathers what was learned since the last brief.
  const learning = await learningForBrief(client.id, today, await lastRanAt(client.id), rules);

  const facts = buildFacts({ windows, account, periscope, meta, previous, sourceErrors, rules });

  let judgment: Judgment | null = null;
  let judgeError: string | null = null;
  try {
    judgment = await judge(facts, previous, today, learning);
  } catch (error) {
    judgeError = errorText(error);
  }

  const { made, dropped } = judgment ? applyJudgment(facts, judgment, previous) : { made: [], dropped: [] };
  const blockers = [...facts.blockers, ...(judgment?.blockers ?? [])];
  if (learning.error) {
    blockers.push({ severity: "info", text: `Maestro could not learn from feedback before this brief: ${learning.error}` });
  }
  if (judgeError) {
    blockers.unshift({ severity: "critical", text: `The write-up step failed: ${judgeError}` });
  }

  const status: Brief["status"] = judgeError
    ? "failed"
    : periscope && meta
      ? "ok"
      : "partial";
  const critical = blockers.some((b) => b.severity === "critical");
  const notify = status !== "ok" || critical || made.length > 0 || Boolean(judgment?.notify);

  const { nextBudgets, ...rest } = facts;
  const brief = briefSchema.parse({
    ...rest,
    status,
    blockers,
    bullets: (judgment?.bullets ?? ["The brief did not finish. Tables below are from code only."]).slice(0, 6),
    notify,
    learned: learning.learned,
    ruleIdeas: learning.ruleIdeas,
  } satisfies Brief);

  const briefId = await saveBrief(client.id, brief);

  // State carries budgets forward. Without Meta there is nothing new to carry, so keep the old one.
  if (meta) {
    const names = new Map(nextBudgets.map((b) => [b.id, b.name]));
    await saveState(client.id, {
      version: 1,
      asOf: windows.yesterday,
      ranOn: today,
      budgets: nextBudgets,
      recommendations: made,
      killConditions: judgment
        ? judgment.killConditions.map((k) => ({
            targetId: k.targetId,
            name: names.get(k.targetId) ?? k.targetId,
            condition: k.condition,
          }))
        : (previous?.killConditions ?? []),
      openItems: (judgment?.openItems ?? previous?.openItems ?? []).slice(0, 8),
    });
  }

  let slack: RunResult["slack"] = "skipped";
  if (notify) {
    if (!process.env.SLACK_WEBHOOK_URL?.trim()) slack = "not configured";
    else {
      try {
        await notifySlack(
          slackText(brief, options.appUrl),
          slackBlocks(brief, options.appUrl, slackButtonsOn() ? briefId : undefined),
        );
        await markNotified(briefId);
        slack = "sent";
      } catch (error) {
        slack = `failed: ${errorText(error)}`;
      }
    }
  }

  return {
    ok: status !== "failed",
    briefId,
    status,
    notify,
    slack,
    recommendations: made.length,
    blockers: blockers.length,
    dropped,
  };
}

type SlackCall = { id: string; name: string; rec: Recommendation };

function briefCalls(brief: Brief): SlackCall[] {
  const calls = [
    ...brief.campaigns.map((c) => ({ id: c.id, name: c.name, rec: c.recommendation })),
    ...brief.adSetsAndCreatives.groups.flatMap((g) =>
      g.adSets.map((a) => ({ id: a.id, name: a.name, rec: a.recommendation })),
    ),
  ].flatMap(({ id, name, rec }) => (rec ? [{ id, name, rec }] : []));
  const order = { kill: 0, raise: 1, trim: 2 } as const;
  return calls.sort((a, b) => order[a.rec.action] - order[b.rec.action]);
}

const callLabel = (rec: Recommendation) =>
  rec.action === "kill"
    ? "Turn off"
    : `${rec.action === "raise" ? "Raise" : "Trim"} ${money(rec.budgetFrom)} → ${money(rec.budgetTo)}`;

const repeatNote = (brief: Brief, rec: Recommendation) =>
  rec.firstAsOf && rec.firstAsOf < brief.asOf ? `repeat since ${rec.firstAsOf}, not done yet` : null;

function briefHead(brief: Brief) {
  const lines = [`*Maestro brief for ${brief.account.name ?? brief.account.id}, ${brief.asOf}*`];
  if (brief.status !== "ok") lines.push(`Run status: ${brief.status}.`);
  lines.push(...brief.bullets.map((b) => `• ${b}`));
  return lines.join("\n");
}

const criticalLines = (brief: Brief) =>
  brief.blockers.filter((b) => b.severity === "critical").map((b) => `• ${b.text}`);

function learnedText(brief: Brief) {
  const parts: string[] = [];
  if (brief.learned?.length) parts.push(["*Learned since the last brief*", ...brief.learned.map((l) => `• ${l}`)].join("\n"));
  if (brief.ruleIdeas?.length) {
    parts.push(
      ["*Feedback Maestro can't follow under the current rules*", ...brief.ruleIdeas.map((l) => `• ${l}`)].join("\n"),
    );
  }
  return parts.length ? parts.join("\n\n") : null;
}

// Plain text version. Slack shows it in notifications, and it is sent alone if Slack refuses the table.
export function slackText(brief: Brief, appUrl?: string) {
  const lines = [briefHead(brief)];
  const calls = briefCalls(brief);
  if (calls.length > 0) {
    lines.push("", "*Calls*");
    calls.forEach(({ name, rec }, i) => {
      const again = repeatNote(brief, rec);
      if (i > 0) lines.push("");
      lines.push(`*${i + 1}. ${callLabel(rec)}: ${readableName(name)}*${again ? ` _(${again})_` : ""}`);
      lines.push(`>*Why:* ${rec.reason}`);
      if (rec.expect) lines.push(`>*What should happen:* ${rec.expect}`);
    });
  }
  const learned = learnedText(brief);
  if (learned) lines.push("", learned);
  const critical = criticalLines(brief);
  if (critical.length > 0) lines.push("", "*Critical*", ...critical);
  if (appUrl) lines.push("", `<${appUrl}/app|Open the brief>`);
  return lines.join("\n");
}

// Slack caps a section at 3,000 characters and all table cells in a message at 10,000.
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const section = (text: string) => ({ type: "section", text: { type: "mrkdwn", text: clip(text, 3000) } });
const cell = (text: string) => ({ type: "raw_text", text });

// Slack allows 50 blocks in a message. Each rated call takes two.
const MAX_RATED_CALLS = 20;

// The calls go in a real Slack table: the call, the ad set, why, and what should happen.
// With a brief id, each call also gets 👍 / 👎 buttons. Clicks land on /api/slack/interact.
export function slackBlocks(brief: Brief, appUrl?: string, briefId?: string) {
  const blocks: object[] = [section(briefHead(brief))];
  const calls = briefCalls(brief);
  if (calls.length > 0) {
    // Long write-ups are cut so the table stays under Slack's limit. The full text is in the app.
    const budget = Math.floor(9000 / calls.length);
    const long = Math.max(120, Math.floor((budget - 120) / 2));
    blocks.push(section("*Calls*"), {
      type: "table",
      column_settings: [{ is_wrapped: true }, { is_wrapped: true }, { is_wrapped: true }, { is_wrapped: true }],
      rows: [
        [cell("Call"), cell("Ad set"), cell("Why"), cell("What should happen")],
        ...calls.map(({ name, rec }) => {
          const again = repeatNote(brief, rec);
          return [
            cell(again ? `${callLabel(rec)} (${again})` : callLabel(rec)),
            cell(clip(readableName(name), 100)),
            cell(clip(rec.reason, long)),
            cell(clip(rec.expect ?? "—", long)),
          ];
        }),
      ],
    });
  }
  if (briefId && calls.length > 0) {
    blocks.push(section("*Was each call right?* Tap 👎 to say what's wrong. Maestro learns from it."));
    calls.slice(0, MAX_RATED_CALLS).forEach(({ id, name, rec }, i) => {
      const value = `${briefId}|${id}`;
      blocks.push(
        { type: "context", elements: [{ type: "mrkdwn", text: clip(`*${i + 1}.* ${callLabel(rec)} · ${readableName(name)}`, 3000) }] },
        {
          type: "actions",
          block_id: `rate-${i}`,
          elements: [
            { type: "button", action_id: "feedback_up", text: { type: "plain_text", text: "👍 Good call", emoji: true }, value },
            { type: "button", action_id: "feedback_down", text: { type: "plain_text", text: "👎 Not right", emoji: true }, value },
          ],
        },
      );
    });
    if (calls.length > MAX_RATED_CALLS) blocks.push(section(`Rate the other ${calls.length - MAX_RATED_CALLS} calls in the app.`));
  }
  const learned = learnedText(brief);
  if (learned) blocks.push(section(learned));
  const critical = criticalLines(brief);
  if (critical.length > 0) blocks.push(section(["*Critical*", ...critical].join("\n")));
  if (appUrl) blocks.push(section(`<${appUrl}/app|Open the brief>`));
  return blocks;
}
