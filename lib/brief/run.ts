import { readMetaAccount, readMetaSnapshot, type MetaAccount, type MetaSnapshot } from "@/lib/meta/snapshot";
import { readPeriscope } from "@/lib/periscope/client";
import type { PeriscopeData } from "@/lib/periscope/parse";
import { notifySlack } from "@/lib/slack/notify";
import { briefWindows, dayIn } from "./dates";
import { buildFacts, money, type Facts } from "./facts";
import { readableName } from "./names";
import { judge, type Judgment } from "./judge";
import { loadRules } from "./rule-store";
import { briefSchema, type Blocker, type Brief, type BriefState, type Recommendation } from "./schema";
import { ensureClient, loadState, markNotified, saveBrief, saveState } from "./store";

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

  const facts = buildFacts({ windows, account, periscope, meta, previous, sourceErrors, rules });

  let judgment: Judgment | null = null;
  let judgeError: string | null = null;
  try {
    judgment = await judge(facts, previous, today);
  } catch (error) {
    judgeError = errorText(error);
  }

  const { made, dropped } = judgment ? applyJudgment(facts, judgment, previous) : { made: [], dropped: [] };
  const blockers = [...facts.blockers, ...(judgment?.blockers ?? [])];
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
        await notifySlack(slackText(brief, options.appUrl));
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

// Slack has no tables, so each call is a short block: the call, then why, then what should happen.
export function slackText(brief: Brief, appUrl?: string) {
  const lines = [`*Maestro brief for ${brief.account.name ?? brief.account.id}, ${brief.asOf}*`];
  if (brief.status !== "ok") lines.push(`Run status: ${brief.status}.`);
  lines.push(...brief.bullets.map((b) => `• ${b}`));

  const calls = [
    ...brief.campaigns.map((c) => ({ name: c.name, rec: c.recommendation })),
    ...brief.adSetsAndCreatives.groups.flatMap((g) => g.adSets.map((a) => ({ name: a.name, rec: a.recommendation }))),
  ].flatMap(({ name, rec }) => (rec ? [{ name, rec }] : []));
  const order = { kill: 0, raise: 1, trim: 2 } as const;
  calls.sort((a, b) => order[a.rec.action] - order[b.rec.action]);

  if (calls.length > 0) {
    lines.push("", "*Calls*");
    calls.forEach(({ name, rec }, i) => {
      const again = rec.firstAsOf && rec.firstAsOf < brief.asOf ? ` _(repeat since ${rec.firstAsOf}, not done yet)_` : "";
      const call =
        rec.action === "kill"
          ? "Turn off"
          : `${rec.action === "raise" ? "Raise" : "Trim"} ${money(rec.budgetFrom)} → ${money(rec.budgetTo)}`;
      if (i > 0) lines.push("");
      lines.push(`*${i + 1}. ${call}: ${readableName(name)}*${again}`);
      lines.push(`>*Why:* ${rec.reason}`);
      if (rec.expect) lines.push(`>*What should happen:* ${rec.expect}`);
    });
  }

  const critical = brief.blockers.filter((b) => b.severity === "critical");
  if (critical.length > 0) {
    lines.push("", "*Critical*", ...critical.map((b) => `• ${b.text}`));
  }

  if (appUrl) lines.push("", `<${appUrl}/app|Open the brief>`);
  return lines.join("\n");
}
