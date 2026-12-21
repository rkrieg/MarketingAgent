import type { Outcome } from "@/lib/brief/outcomes";
import type { Recommendation } from "@/lib/brief/schema";
import { money, shortDay } from "./format";
import { Badge } from "./ui";

// How a budget call and its outcome look, the same on the brief and in History.

export const actionMeta = {
  kill: { label: "Turn off", dot: "bg-critical-solid", text: "text-critical", chip: "text-critical border-critical-line bg-critical-bg", arrow: "✕" },
  raise: { label: "Raise", dot: "bg-good-solid", text: "text-good", chip: "text-good border-good-line bg-good-bg", arrow: "↑" },
  trim: { label: "Trim", dot: "bg-warning-solid", text: "text-warning", chip: "text-warning border-warning-line bg-warning-bg", arrow: "↓" },
} as const;

export function CallChip({ rec }: { rec: Recommendation }) {
  const style = actionMeta[rec.action];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-semibold ${style.chip}`}>
      <span aria-hidden>{style.arrow}</span>
      {style.label}
      {rec.action !== "kill" ? (
        <span className="font-medium tabular-nums">
          {money(rec.budgetFrom)} → {money(rec.budgetTo)}
        </span>
      ) : null}
    </span>
  );
}

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  switch (outcome.state) {
    case "done":
      return <Badge tone="good">Done</Badge>;
    case "not_done":
      return <Badge tone="warning">Not done</Badge>;
    case "changed":
      return <Badge tone="info">Changed to {money(outcome.budget)}</Badge>;
    case "off":
      return <Badge tone="info">Turned off instead</Badge>;
    case "waiting":
      return <Badge>Waiting</Badge>;
  }
}

export function RepeatBadge({ firstDay }: { firstDay: string | null }) {
  return firstDay ? <Badge tone="accent">Repeat since {shortDay(firstDay)}</Badge> : null;
}
