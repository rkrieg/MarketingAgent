import type { Metadata } from "next";
import { Suspense } from "react";
import { listRuleChanges, ruleClientId } from "@/lib/brief/rule-store";
import { changedRules, defaultRules, ruleInfo, showRule } from "@/lib/brief/rules";
import { canEditRules } from "@/lib/users";
import { currentUser } from "../current-user";
import { Callout, Card, PageHeader } from "../ui";
import { RulesForm } from "./rules-form";

export const metadata: Metadata = { title: "Rules · Maestro" };

function when(date: Date) {
  return date.toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

async function RulesBody() {
  const user = await currentUser();
  if (!user) return null;

  const clientId = await ruleClientId();
  // One extra row, so the oldest change shown still has something to compare with.
  const saved = clientId ? await listRuleChanges(clientId, 21) : [];
  const current = saved[0]?.rules ?? defaultRules;
  const log = saved.slice(0, 20).map((change, index) => ({
    ...change,
    before: saved[index + 1]?.rules ?? defaultRules,
  }));
  const canEdit = canEditRules(user.role) && clientId !== null;

  return (
    <>
      {canEdit ? null : (
        <Callout tone="info" title={clientId ? "You can read the rules. Admins can change them." : "Rules can be changed after the first daily brief."} />
      )}
      <RulesForm saved={current} basedOn={saved[0]?.id ?? null} canEdit={canEdit} />

      <Card title="Always on" description="These keep the advice safe and can't be changed here.">
        <ul className="flex flex-col gap-3 text-sm leading-relaxed text-body">
          {[
            "Maestro only gives advice. It never changes anything in Meta.",
            "An ad set whose ads are all rejected is never raised, because it isn't running.",
            "Ad sets are compared with this account's own average, not a fixed target. Buy Before You Sell is compared with itself.",
            "Revenue from the last two days is left out, because it is still coming in.",
          ].map((text) => (
            <li key={text} className="flex gap-3">
              <svg viewBox="0 0 16 16" aria-hidden className="mt-1 size-4 shrink-0 text-subtle">
                <path
                  d="M4.5 7V5.25a3.5 3.5 0 017 0V7M3.75 7h8.5v6.25h-8.5z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </svg>
              {text}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Change log" description={log.length ? undefined : "No changes yet. Maestro is using the starting rules."} flush>
        {log.length > 0 ? (
          <ul className="divide-y divide-line">
            {log.map((change) => (
              <li key={change.id} className="flex flex-col gap-1 px-5 py-3.5">
                {changedRules(change.before, change.rules).map((key) => (
                  <span key={key} className="text-sm text-fg">
                    {ruleInfo[key].label}:{" "}
                    <span className="tabular-nums text-muted">
                      {showRule(key, change.before[key])} → <span className="font-medium text-fg">{showRule(key, change.rules[key])}</span>
                    </span>
                  </span>
                ))}
                <span className="text-xs text-subtle [overflow-wrap:anywhere]">
                  {change.changedBy} · {when(change.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    </>
  );
}

export default function RulesPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title="Rules" description="How Maestro decides what to recommend. Changes apply from the next daily brief." />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-raised" />}>
        <RulesBody />
      </Suspense>
    </div>
  );
}
