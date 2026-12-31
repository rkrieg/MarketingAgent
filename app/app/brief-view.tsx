import Link from "next/link";
import type { ReactNode } from "react";
import { dayIn, daysBetween } from "@/lib/brief/dates";
import { listBriefDays, loadDayCalls, type HistoryCall, type HistoryDay } from "@/lib/brief/history";
import { defaultRules, type Rules } from "@/lib/brief/rules";
import { readableName } from "@/lib/brief/names";
import { briefById } from "@/lib/brief/store";
import { feedbackForDay, type FeedbackRow } from "@/lib/learning/feedback";
import type { AdSetRow, Blocker, Brief, CampaignRow, CreativeRow, Kpi, Recommendation } from "@/lib/brief/schema";
import { currentUser } from "./current-user";
import { actionMeta, CallChip, OutcomeBadge, RepeatBadge } from "./call";
import { CallFeedback } from "./call-feedback";
import { TellMaestro } from "./lessons/tell-maestro";
import { DayNav } from "./day-nav";
import { dash, isDay, longDay, money, plural, shortDay, splitName } from "./format";
import { Badge, Callout, Card, PageHeader, StatusIcon } from "./ui";
import { Note, Widget } from "./widget";
import { BriefTabs, TabLink } from "./brief-tabs";

// One saved brief, the latest unless ?date= asks for another. brief_state is never shown.
// Money numbers are from the Periscope sheet. Status, budgets, learning, hook and hold are from Meta.

function compactMoney(value: number | null | undefined) {
  if (value === null || value === undefined) return dash;
  if (Math.abs(value) >= 1000) return `$${(value / 1000).toFixed(1)}K`;
  return money(value, value < 100);
}

function count(value: number | null | undefined) {
  return value === null || value === undefined ? dash : value.toLocaleString("en-US");
}

function roas(value: number | null | undefined) {
  return value === null || value === undefined ? dash : value.toFixed(2);
}

function pct(value: number | null | undefined) {
  return value === null || value === undefined ? dash : `${(value * 100).toFixed(1)}%`;
}

function ratio(a: number | null | undefined, b: number | null | undefined) {
  return a === null || a === undefined || !b ? null : a / b;
}

function span(range: { start: string; end: string }) {
  return `${shortDay(range.start)} – ${shortDay(range.end)}`;
}

// ---------- small pieces ----------

function Name({ name, tags }: { name: string; tags?: ReactNode }) {
  const { title, detail } = splitName(name);
  return (
    <div className="flex min-w-[216px] flex-col">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-fg [overflow-wrap:anywhere]">{title}</span>
        {tags}
      </div>
      {detail ? <span className="text-xs text-subtle [overflow-wrap:anywhere]">{detail}</span> : null}
    </div>
  );
}

function Status({ status, learning }: { status: string | null; learning?: string | null }) {
  const map: Record<string, { label: string; dot: string }> = {
    ACTIVE: { label: "Active", dot: "bg-good-solid" },
    NOT_ACTIVE: { label: "Off", dot: "bg-faint" },
    WITH_ISSUES: { label: "Issues", dot: "bg-warning-solid" },
    DISAPPROVED: { label: "Disapproved", dot: "bg-critical-solid" },
    PENDING_REVIEW: { label: "In review", dot: "bg-info-solid" },
    IN_PROCESS: { label: "Processing", dot: "bg-info-solid" },
  };
  const s = status ? (map[status] ?? { label: status.toLowerCase().replaceAll("_", " "), dot: "bg-faint" }) : null;
  const learningLabel =
    learning === "FAIL" ? "Learning limited" : learning === "LEARNING" ? "Learning" : null;

  return (
    <div className="flex flex-col">
      <span className="inline-flex items-center gap-2 text-body">
        <span className={`size-2 rounded-full ${s?.dot ?? "bg-faint"}`} />
        {s?.label ?? dash}
      </span>
      {learningLabel ? <span className="text-xs text-subtle">{learningLabel}</span> : null}
    </div>
  );
}

function VsAccount({ value }: { value: number | null }) {
  if (value === null) return <span className="text-subtle">{dash}</span>;
  const change = (value - 1) * 100;
  if (Math.abs(change) < 0.5) return <span className="text-muted">even</span>;
  return (
    <span className={change > 0 ? "text-good" : "text-warning"}>
      {change > 0 ? "+" : "−"}
      {Math.abs(change).toFixed(0)}%
    </span>
  );
}

function Call({ rec }: { rec: Recommendation | null }) {
  if (!rec) return <span className="text-subtle">{dash}</span>;
  return (
    <div className="flex w-[200px] flex-col items-start gap-2">
      <CallChip rec={rec} />
      <span className="text-xs text-muted">{rec.reason}</span>
    </div>
  );
}

function Delta({
  now,
  before,
  label,
  upIsGood,
}: {
  now: number | null | undefined;
  before: number | null | undefined;
  label: string;
  upIsGood: boolean | null;
}) {
  const change = ratio(now, before);
  if (change === null) return <span className="text-subtle">No comparison</span>;
  const diff = (change - 1) * 100;
  const flat = Math.abs(diff) < 0.5;
  const tone =
    flat || upIsGood === null ? "text-muted" : diff > 0 === upIsGood ? "text-good" : "text-warning";
  return (
    <span className={tone}>
      {flat ? "—" : diff > 0 ? "▲" : "▼"} {Math.abs(diff).toFixed(1)}%{" "}
      <span className="text-subtle">{label}</span>
    </span>
  );
}

// ---------- table scaffolding ----------

const th = "px-2 py-2 [&:not(.text-left):not(.text-center)]:text-right text-xs font-medium uppercase tracking-wide text-subtle whitespace-nowrap";
// Cells stay on one line unless they carry the "wrap" class (names, calls, issues).
const cell = "px-2 [&:not(.text-left)]:text-right align-top tabular-nums text-body [&:not(.wrap)]:whitespace-nowrap";
const td = `${cell} py-4`;
// The column that stays put is solid, so the numbers scrolling under it can't be read through it.
// It covers the row's own line, so it draws one.
const stickyTh = "sticky left-0 z-10 bg-frost pl-4 sm:pl-6 text-left";
const stickyTd = "sticky left-0 z-10 bg-frost pl-4 sm:pl-6 text-left shadow-[inset_0_1px_0_var(--line)] transition-colors group-hover:bg-frost-hover";

function Scroll({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  );
}

function Row({ children, dim = false }: { children: ReactNode; dim?: boolean }) {
  return (
    <tr className={`group border-t border-line transition-colors hover:bg-row-hover ${dim ? "opacity-60" : ""}`}>
      {children}
    </tr>
  );
}

// ---------- sections ----------

function accountKpi(brief: Brief, window: "7d" | "14d" | "8w", segment: "core" | "bbys" | "allIn") {
  return brief.accountKpis?.rows.find((r) => r.window === window && r.segment === segment)?.kpi ?? null;
}

function KpiTiles({ brief }: { brief: Brief }) {
  const d7 = accountKpi(brief, "7d", "core");
  const d14 = accountKpi(brief, "14d", "core");
  const w8 = accountKpi(brief, "8w", "core");
  if (!d7 || !d14 || !w8) return null;

  const prior = (key: "spend" | "leads") =>
    d14[key] !== null && d7[key] !== null ? (d14[key] as number) - (d7[key] as number) : null;

  const tiles = [
    {
      label: "Spend",
      value: compactMoney(d7.spend),
      delta: <Delta now={d7.spend} before={prior("spend")} label="vs prior 7d" upIsGood={null} />,
      base: `8w avg ${compactMoney(w8.spend !== null ? (w8.spend / 56) * 7 : null)} / 7d`,
    },
    {
      label: "Leads",
      value: count(d7.leads),
      delta: <Delta now={d7.leads} before={prior("leads")} label="vs prior 7d" upIsGood />,
      base: `8w avg ${count(w8.leads !== null ? Math.round((w8.leads / 56) * 7) : null)} / 7d`,
    },
    {
      label: "Cost per lead (CPL)",
      value: money(d7.cpl, true),
      delta: <Delta now={d7.cpl} before={d14.cpl} label="vs 14d" upIsGood={false} />,
      base: `8w baseline ${money(w8.cpl, true)}`,
    },
    {
      label: "Return on spend (ROAS)",
      value: roas(d7.roas),
      delta: <Delta now={d7.roas} before={d14.roas} label="vs 14d" upIsGood />,
      base: `8w baseline ${roas(w8.roas)}`,
    },
    {
      label: "Revenue per lead",
      value: money(d7.rpl, true),
      delta: <Delta now={d7.rpl} before={d14.rpl} label="vs 14d" upIsGood />,
      base: `8w baseline ${money(w8.rpl, true)}`,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
      {tiles.map((tile) => (
        <div key={tile.label} className="glass flex flex-col gap-2 rounded-2xl p-4 last:col-span-2 xl:last:col-span-1">
          <span className="text-sm text-muted">{tile.label}</span>
          <span className="text-3xl font-semibold tracking-tight tabular-nums text-fg">{tile.value}</span>
          <span className="text-xs">{tile.delta}</span>
          <span className="text-xs text-subtle">{tile.base}</span>
        </div>
      ))}
    </div>
  );
}

function KpiMatrix({ brief }: { brief: Brief }) {
  const windows = [
    { key: "7d" as const, label: "Last 7 days" },
    { key: "14d" as const, label: "Last 14 days" },
    { key: "8w" as const, label: "8-week baseline" },
  ];
  const segments = [
    { key: "core" as const, label: "Core" },
    { key: "bbys" as const, label: "BBYS" },
    { key: "allIn" as const, label: "All-in" },
  ];
  const funnelLabels = accountKpi(brief, "7d", "allIn")?.funnel.map((f) => f.label) ?? [];
  const metrics: { label: string; show: (k: Kpi) => string; revenue?: boolean }[] = [
    { label: "Spend", show: (k) => money(k.spend) },
    { label: "Leads", show: (k) => count(k.leads) },
    { label: "CPL", show: (k) => money(k.cpl, true) },
    { label: "Revenue", show: (k) => money(k.revenue), revenue: true },
    { label: "Revenue per lead", show: (k) => money(k.rpl, true), revenue: true },
    { label: "ROAS", show: (k) => roas(k.roas), revenue: true },
  ];

  const row = (label: string, show: (k: Kpi) => string, note?: boolean) => (
    <Row key={label}>
      <td className={`${cell} py-2 ${stickyTd} text-body`}>
        {label}
        {note ? <span className="text-subtle">*</span> : null}
      </td>
      {windows.map((w) =>
        segments.map((s, i) => {
          const k = accountKpi(brief, w.key, s.key);
          return (
            <td
              key={`${w.key}-${s.key}`}
              className={`${cell} py-2 ${i === 0 ? "border-l border-line" : ""} ${
                s.key === "allIn" ? "font-semibold text-fg" : ""
              } ${w.key === "8w" ? "text-muted" : ""}`}
            >
              {k ? show(k) : dash}
            </td>
          );
        }),
      )}
    </Row>
  );

  return (
    <Scroll>
      <thead>
        <tr>
          <th className={`${th} ${stickyTh}`} rowSpan={2}>
            Metric
          </th>
          {windows.map((w) => (
            <th key={w.key} colSpan={3} className={`${th} border-l border-line text-center text-body`}>
              {w.label}
            </th>
          ))}
        </tr>
        <tr className="border-t border-line">
          {windows.map((w) =>
            segments.map((s, i) => (
              <th key={`${w.key}-${s.key}`} className={`${th} ${i === 0 ? "border-l border-line" : ""}`}>
                {s.label}
              </th>
            )),
          )}
        </tr>
      </thead>
      <tbody>
        {metrics.map((m) => row(m.label, m.show, m.revenue))}
        {funnelLabels.length > 0 ? (
          <tr className="border-t border-line">
            <td colSpan={10} className="px-4 pb-2 pt-4 sm:px-6 text-xs font-medium uppercase tracking-wide text-subtle">
              Funnel
            </td>
          </tr>
        ) : null}
        {funnelLabels.map((label) => row(label, (k) => pct(k.funnel.find((f) => f.label === label)?.value)))}
      </tbody>
    </Scroll>
  );
}

function CampaignTable({ brief }: { brief: Brief }) {
  const seg = (c: CampaignRow, w: "7d" | "14d") => accountKpi(brief, w, c.bbys ? "bbys" : "core")?.roas ?? null;
  return (
    <Scroll>
      <thead>
        <tr>
          <th className={`${th} ${stickyTh}`} rowSpan={2}>
            Campaign
          </th>
          <th className={`${th} text-left`} rowSpan={2}>
            Status
          </th>
          <th className={th} rowSpan={2}>
            Budget
          </th>
          <th className={`${th} text-left`} rowSpan={2}>
            Call
          </th>
          <th colSpan={4} className={`${th} border-l border-line text-center text-body`}>
            Last 7 days
          </th>
          <th colSpan={5} className={`${th} border-l border-line text-center text-body`}>
            Last 14 days
          </th>
        </tr>
        <tr className="border-t border-line">
          {["Spend", "Leads", "CPL", "ROAS*"].map((h, i) => (
            <th key={`7-${h}`} className={`${th} ${i === 0 ? "border-l border-line" : ""}`}>
              {h}
            </th>
          ))}
          {["Spend", "Leads", "CPL", "ROAS*", "vs acct"].map((h, i) => (
            <th key={`14-${h}`} className={`${th} ${i === 0 ? "border-l border-line" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {brief.campaigns.map((c) => (
          <Row key={c.id} dim={c.status !== null && c.status !== "ACTIVE"}>
            <td className={`${td} ${stickyTd} wrap`}>
              <Name name={c.name} tags={c.bbys ? <Badge tone="info">BBYS</Badge> : null} />
            </td>
            <td className={`${td} text-left`}>
              <Status status={c.status} />
            </td>
            <td className={td}>
              {c.dailyBudget ? (
                <span className="flex flex-col items-end">
                  {money(c.dailyBudget)}/day <span className="text-xs text-subtle">CBO</span>
                </span>
              ) : c.lifetimeBudget ? (
                `${money(c.lifetimeBudget)} total`
              ) : (
                <span className="text-subtle">Ad set level</span>
              )}
            </td>
            <td className={`${td} text-left wrap`}>
              <Call rec={c.recommendation} />
            </td>
            <td className={`${td} border-l border-line`}>{money(c.d7.spend)}</td>
            <td className={td}>{count(c.d7.leads)}</td>
            <td className={td}>{money(c.d7.cpl, true)}</td>
            <td className={td}>{roas(c.d7.roas)}</td>
            <td className={`${td} border-l border-line`}>{money(c.d14.spend)}</td>
            <td className={td}>{count(c.d14.leads)}</td>
            <td className={td}>{money(c.d14.cpl, true)}</td>
            <td className={td}>{roas(c.d14.roas)}</td>
            <td className={td}>
              <VsAccount value={ratio(c.d14.roas, seg(c, "14d"))} />
            </td>
          </Row>
        ))}
      </tbody>
    </Scroll>
  );
}

function AdSetTable({ brief, adSets }: { brief: Brief; adSets: AdSetRow[] }) {
  const sorted = [...adSets].sort(
    (a, b) =>
      Number(Boolean(b.recommendation)) - Number(Boolean(a.recommendation)) ||
      Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") ||
      (b.d14.spend ?? 0) - (a.d14.spend ?? 0),
  );
  const heads = ["Spend 14d", "Leads 14d", "CPL 7d", "CPL 14d", "ROAS 14d*", "vs acct", "CPL 8w", "Hook / hold", "Life leads"];
  return (
    <Scroll>
      <thead>
        <tr>
          <th className={`${th} ${stickyTh}`}>Ad set</th>
          <th className={`${th} text-left`}>Status</th>
          <th className={th}>Budget</th>
          <th className={`${th} text-left`}>Call</th>
          {heads.map((h, i) => (
            <th key={h} className={`${th} ${i === 0 ? "border-l border-line" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted.map((a) => {
          const acct = accountKpi(brief, "14d", a.bbys ? "bbys" : "core")?.roas ?? null;
          return (
            <Row key={a.id} dim={a.status !== null && a.status !== "ACTIVE"}>
              <td className={`${td} ${stickyTd} wrap`}>
                <Name
                  name={a.name}
                  tags={
                    <>
                      {a.bbys ? <Badge tone="info">BBYS</Badge> : null}
                      {a.isNew ? <Badge tone="accent">New · {a.ageDays}d</Badge> : null}
                      {a.killGate ? <Badge tone="critical">{a.killGate === "gate1" ? "Kill gate 1" : "Kill gate 2"}</Badge> : null}
                    </>
                  }
                />
              </td>
              <td className={`${td} text-left`}>
                <Status status={a.status} learning={a.learningStage} />
              </td>
              <td className={td}>
                {a.budgetOwner === "campaign" ? (
                  <span className="text-subtle">CBO</span>
                ) : a.dailyBudget ? (
                  `${money(a.dailyBudget)}/day`
                ) : (
                  `${money(a.lifetimeBudget)} total`
                )}
              </td>
              <td className={`${td} text-left wrap`}>
                <Call rec={a.recommendation} />
              </td>
              <td className={`${td} border-l border-line`}>{money(a.d14.spend)}</td>
              <td className={td}>{count(a.d14.leads)}</td>
              <td className={td}>{money(a.d7.cpl, true)}</td>
              <td className={td}>{money(a.d14.cpl, true)}</td>
              <td className={td}>{roas(a.d14.roas)}</td>
              <td className={td}>
                <VsAccount value={ratio(a.d14.roas, acct)} />
              </td>
              <td className={`${td} text-muted`}>{money(a.baseline.cpl, true)}</td>
              <td className={td}>
                {a.hookRate === null ? (
                  dash
                ) : (
                  <>
                    {pct(a.hookRate)} <span className="text-subtle">/ {pct(a.holdRate)}</span>
                  </>
                )}
              </td>
              <td className={td}>{a.checks ? count(a.checks.lifetimeLeads) : dash}</td>
            </Row>
          );
        })}
      </tbody>
    </Scroll>
  );
}

function CreativeTable({ creatives }: { creatives: CreativeRow[] }) {
  return (
    <Scroll>
      <thead>
        <tr>
          <th className={`${th} ${stickyTh}`}>Ad</th>
          <th className={`${th} text-left`}>Ad set</th>
          <th className={`${th} text-left`}>Created</th>
          <th className={`${th} text-left`}>Status</th>
          {["Spend 7d", "Leads", "CPL", "Hook", "Hold"].map((h) => (
            <th key={h} className={th}>
              {h}
            </th>
          ))}
          <th className={`${th} text-left`}>Issue</th>
        </tr>
      </thead>
      <tbody>
        {creatives.map((ad) => (
          <Row key={ad.id}>
            <td className={`${td} ${stickyTd} wrap`}>
              <span className="block min-w-[224px] max-w-[320px] font-medium text-fg [overflow-wrap:anywhere]">
                {ad.name}
              </span>
            </td>
            <td className={`${td} wrap text-left`}>
              <span className="block min-w-[160px] max-w-[240px] text-muted [overflow-wrap:anywhere]">
                {ad.adSetName ? splitName(ad.adSetName).title : ad.adSetId}
              </span>
            </td>
            <td className={`${td} text-left`}>{shortDay(ad.createdOn)}</td>
            <td className={`${td} text-left`}>
              <Status status={ad.status} />
            </td>
            <td className={td}>{money(ad.spend)}</td>
            <td className={td}>{count(ad.leads)}</td>
            <td className={td}>{money(ad.cpl, true)}</td>
            <td className={td}>{pct(ad.hookRate)}</td>
            <td className={td}>{pct(ad.holdRate)}</td>
            <td className={`${td} wrap text-left`}>
              <span className="block min-w-[160px] max-w-[240px] text-xs text-critical">{ad.disapproval ?? ""}</span>
            </td>
          </Row>
        ))}
      </tbody>
    </Scroll>
  );
}

const severityMeta: Record<Blocker["severity"], { label: string; icon: "x" | "alert" | "info"; text: string }> = {
  critical: { label: "Critical", icon: "x", text: "text-critical" },
  warning: { label: "Warning", icon: "alert", text: "text-warning" },
  info: { label: "Info", icon: "info", text: "text-muted" },
};

function Blockers({ blockers }: { blockers: Blocker[] }) {
  if (blockers.length === 0) {
    return <p className="px-4 sm:px-6 py-6 text-sm text-muted">Nothing blocking.</p>;
  }
  const order: Blocker["severity"][] = ["critical", "warning", "info"];
  return (
    <ul className="divide-y divide-line">
      {order.flatMap((severity) =>
        blockers
          .filter((b) => b.severity === severity)
          .map((b, i) => (
            <li key={`${severity}-${i}`} className="flex gap-4 px-4 sm:px-6 py-4">
              <StatusIcon kind={severityMeta[severity].icon} className={`${severityMeta[severity].text}`} />
              <div className="flex min-w-0 flex-col gap-1">
                <span className={`text-xs font-medium uppercase tracking-wide ${severityMeta[severity].text}`}>
                  {severityMeta[severity].label}
                </span>
                <span className="text-sm text-body [overflow-wrap:anywhere]">{b.text}</span>
              </div>
            </li>
          )),
      )}
    </ul>
  );
}

const callOrder = { kill: 0, raise: 1, trim: 2 } as const;

// The call, why, and what should happen, side by side. On a phone each call stacks with its labels.
// App and Claude votes carry an email. Show the part before the @.
const voterLabel = (row: FeedbackRow) => (row.source === "slack" ? row.voterName : row.voterName.split("@")[0]);
type CallVote = FeedbackRow & { targetId: string; verdict: "up" | "down" };

function Calls({ calls, briefId, votes, me }: { calls: HistoryCall[]; briefId: string; votes: CallVote[]; me: string }) {
  const rated = new Set(votes.filter((v) => v.voter === me).map((v) => v.targetId));
  if (calls.length === 0) {
    return <p className="px-4 sm:px-6 py-6 text-sm text-muted">No budget changes for this day.</p>;
  }
  const sorted = [...calls].sort((a, b) => callOrder[a.rec.action] - callOrder[b.rec.action]);
  const columns = "lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-6";
  return (
    <div>
      <div className={`hidden border-b border-line px-4 sm:px-6 py-2 text-xs font-medium text-subtle ${columns}`}>
        <span>Call</span>
        <span>Why</span>
        <span>What should happen</span>
      </div>
      <ul className="divide-y divide-line">
        {sorted.map((call) => {
          const style = actionMeta[call.rec.action];
          const done = rated.has(call.targetId);
          return (
            <li key={call.key} className={`flex flex-col gap-4 border-l-2 px-4 sm:px-6 py-4 transition ${done ? "border-l-transparent bg-raised/40" : "border-l-primary"} ${columns}`} title={call.name}>
              <div className="flex min-w-0 flex-col items-start gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className={`size-2 shrink-0 rounded-full ${style.dot}`} />
                  <span className={style.text}>
                    {call.rec.action === "kill"
                      ? "Turn off"
                      : `${style.label} ${money(call.rec.budgetFrom)} → ${money(call.rec.budgetTo)}`}
                  </span>
                </span>
                <span className="text-sm text-fg [overflow-wrap:anywhere]">{splitName(call.name).title}</span>
                <span className="flex flex-wrap gap-2">
                  <RepeatBadge firstDay={call.firstDay} />
                  {call.outcome.state !== "waiting" ? <OutcomeBadge outcome={call.outcome} /> : null}
                </span>
                <div className="mt-2 w-full">
                <CallFeedback
                  briefId={briefId}
                  targetId={call.targetId}
                  mine={(() => {
                    const own = votes.find((v) => v.targetId === call.targetId && v.voter === me);
                    return own ? { verdict: own.verdict, note: own.note } : null;
                  })()}
                  others={votes
                    .filter((v) => v.targetId === call.targetId && v.voter !== me)
                    .map((v) => ({ verdict: v.verdict, note: v.note, name: voterLabel(v), source: v.source }))}
                />
                </div>
              </div>
              <CallText label="Why" text={call.rec.reason} />
              <CallText label="What should happen" text={call.rec.expect ?? null} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// How many of the day's calls this person has answered.
function ReviewProgress({ done, total }: { done: number; total: number }) {
  const all = done >= total;
  return (
    <span className="flex items-center gap-2 text-sm text-muted">
      <span className="h-2 w-20 overflow-hidden rounded-full bg-line" aria-hidden>
        <span className={`block h-full rounded-full ${all ? "bg-good" : "bg-primary"}`} style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </span>
      <span className={`tabular-nums ${all ? "font-medium text-good" : ""}`}>{all ? "All reviewed" : `${done} of ${total} reviewed`}</span>
    </span>
  );
}

function CallText({ label, text }: { label: string; text: string | null }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-xs font-medium text-subtle lg:hidden">{label}</span>
      <span className={`text-sm [overflow-wrap:anywhere] ${text ? "text-body" : "text-subtle"}`}>
        {text ?? "Older briefs did not write this."}
      </span>
    </div>
  );
}

// What happened to the calls in the brief before this one.
function FollowUp({ previous }: { previous: HistoryDay }) {
  const done = previous.calls.filter((call) => call.outcome.state === "done").length;
  const open = previous.calls.filter((call) => call.outcome.state === "not_done").length;
  const total = previous.calls.length;
  const other = total - done - open;
  return (
    <Card
      title={`What happened to ${new Date(`${previous.day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}'s calls`}
      description={`The brief from ${longDay(previous.day)}, checked against Meta.`}
      action={
        <Link href={`/app?date=${previous.day}`} className="text-sm font-medium text-muted underline underline-offset-2 hover:text-fg">
          Open
        </Link>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-sm text-body">
          <span className="font-semibold text-fg">
            {done} of {total}
          </span>{" "}
          done in Meta
        </p>
        <div aria-hidden className="h-2 overflow-hidden rounded-full bg-raised">
          <div className="h-full rounded-full bg-good-solid" style={{ width: `${(done / total) * 100}%` }} />
        </div>
        <p className="text-sm text-muted">
          {open === 0 ? "Nothing left open." : `${open} not done.`}
          {other > 0 ? ` ${other} changed another way.` : ""}
        </p>
      </div>
    </Card>
  );
}

const termsFor = (rules: Rules) => [
  ["Core", "Everything except Buy Before You Sell."],
  ["BBYS", "Buy Before You Sell, kept apart because it performs differently."],
  ["All-in", "Core and BBYS together."],
  ["CPL", "Cost per lead. Spend divided by leads. Lower is better."],
  ["ROAS", "Return on ad spend. Revenue divided by spend. At 1.00 the ads earn back what they cost."],
  ["vs acct", "14-day ROAS next to the account's own ROAS. +20% means 20% better than the account."],
  ["Hook / hold", "Share of impressions that watched 3 seconds, and share that reached a ThruPlay."],
  ["Kill gate", `An ad set spent $${rules.killNoLeadSpend} with no leads, or a new one spent $${rules.killHighCplSpend} at a CPL above ${rules.killHighCplMultiple}x the account.`],
];

function Terms({ rules }: { rules: Rules }) {
  return (
    <dl className="grid gap-x-8 gap-y-4 px-4 py-4 sm:grid-cols-2 sm:px-6">
      {termsFor(rules).map(([term, meaning]) => (
        <div key={term} className="flex flex-col">
          <dt className="text-sm font-medium text-fg">{term}</dt>
          <dd className="text-sm text-muted">{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

// ---------- page ----------

// Briefs saved before `kind` existed only carry the wording.
const isFollowUp = (blocker: Blocker) => blocker.kind === "followUp" || /^(Made|Not made): /.test(blocker.text);

export async function BriefPageBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) return null;

  const wanted = (await searchParams).date;
  const days = await listBriefDays();
  if (days.length === 0) {
    return (
      <>
        <PageHeader title="Daily brief" />
        <Card>
          <p className="text-sm text-muted">No brief yet. The daily run saves one here each day.</p>
        </Card>
      </>
    );
  }

  const dayList = days.map((item) => item.day);
  const chosen = isDay(wanted) ? days.find((item) => item.day === wanted) : days[0];
  const [row, dayCalls] = chosen ? await Promise.all([briefById(chosen.id), loadDayCalls(chosen.day)]) : [null, null];
  // General notes from Claude share the day but belong to no call.
  const votes = (row?.clientId && chosen ? await feedbackForDay(row.clientId, chosen.day) : []).filter(
    (v): v is CallVote => v.targetId !== null && v.verdict !== null,
  );

  if (!chosen || !row?.brief || !dayCalls) {
    return (
      <>
        <PageHeader title="Daily brief" aside={<DayNav days={dayList} day={chosen?.day ?? null} />} />
        <Card>
          <p className="text-sm text-muted">
            {chosen
              ? "This brief was saved in an older format and can't be shown."
              : `There is no brief for ${longDay(wanted as string)}. Pick another date, or `}
            {chosen ? null : (
              <Link href="/app" className="font-medium text-fg underline underline-offset-2">
                open the latest
              </Link>
            )}
            {chosen ? null : "."}
          </p>
        </Card>
      </>
    );
  }

  const b = row.brief;
  const ranAt = row.ranAt.toLocaleString("en-US", {
    timeZone: b.account.timezone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

  const allAdSets = b.adSetsAndCreatives.groups.flatMap((g) => g.adSets);
  const { calls, previous } = dayCalls;
  const mine = new Set(votes.filter((v) => v.voter === user.email).map((v) => v.targetId));
  const reviewed = calls.filter((call) => mine.has(call.targetId)).length;
  const issues = b.blockers.filter((blocker) => !isFollowUp(blocker));
  const isLatest = chosen.day === dayList[0];
  // The run is once a day, so a gap of two days means at least one was missed.
  const missed = isLatest && daysBetween(chosen.day, dayIn(b.account.timezone)) >= 2;
  const critical = issues.filter((x) => x.severity === "critical").length;
  const warnings = issues.filter((x) => x.severity === "warning").length;
  const gates = b.adSetsAndCreatives.raiseGates;
  const noSheet = b.accountKpis === null;

  const statusBadge =
    b.status === "ok" ? (
      <Badge tone="good">Complete</Badge>
    ) : b.status === "partial" ? (
      <Badge tone="warning">Partial</Badge>
    ) : (
      <Badge tone="critical">Failed</Badge>
    );
  const creatives = b.adSetsAndCreatives.newCreatives;
  const activeAdSets = allAdSets.filter((a) => a.status === "ACTIVE").length;

  const today = (
    <div className="flex flex-col gap-4">
      {critical > 0 ? (
        <Callout tone="critical" title={plural(critical, "critical issue")}>
          Look at this before changing budgets. <TabLink to="issues">See issues</TabLink>
        </Callout>
      ) : null}
      {b.learned?.length ? (
        <Callout tone="info" title="Learned since the last brief">
          <ul className="flex flex-col gap-1">
            {b.learned.map((lesson, i) => (
              <li key={i}>{lesson}</li>
            ))}
          </ul>
          <Link href="/app/lessons" className="mt-1 inline-block font-medium text-fg underline underline-offset-2">
            See all lessons
          </Link>
        </Callout>
      ) : null}
      {b.ruleIdeas?.length ? (
        <Callout tone="warning" title="Feedback Maestro can't follow under the current rules">
          <ul className="flex flex-col gap-1">
            {b.ruleIdeas.map((idea, i) => (
              <li key={i}>{idea}</li>
            ))}
          </ul>
          <span className="mt-1 block">The rules win until someone changes them.</span>
        </Callout>
      ) : null}
      <Card
        title="Budget changes"
        description={calls.length > 0 ? "Answer each call with 👍 or 👎, or tell Maestro about them all at once. It learns from both." : undefined}
        action={calls.length > 0 ? <ReviewProgress done={reviewed} total={calls.length} /> : undefined}
        flush
      >
        {calls.length > 0 ? (
          <div className="flex flex-col gap-2 border-b border-line bg-raised/50 px-4 sm:px-6 py-4">
            <p className="text-sm text-body">
              <span className="font-medium text-fg">Review them all at once:</span> type or say your take on any of the calls below, and how you
              want things done from now on. Maestro marks each call you mention.
            </p>
            <TellMaestro
              briefId={chosen.id}
              compact
              rows={4}
              placeholder={`e.g. The ${readableName(calls[0].name)} call is right. Don't turn anything off before Friday.`}
            />
          </div>
        ) : null}
        <Calls calls={calls} briefId={chosen.id} votes={votes} me={user.email} />
      </Card>
      <div className={`grid items-start gap-4 ${previous ? "lg:grid-cols-[1.25fr_1fr]" : ""}`}>
        <Card title="Key points">
          <ul className="flex flex-col gap-4">
            {b.bullets.map((bullet, i) => (
              <li key={i} className="flex gap-4 text-sm text-body">
                <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-faint" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{bullet}</span>
              </li>
            ))}
          </ul>
        </Card>
        {previous ? <FollowUp previous={previous} /> : null}
      </div>
    </div>
  );

  const performance = noSheet ? (
    <Card>
      <p className="text-sm text-muted">No sheet numbers in this run.</p>
    </Card>
  ) : (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">Last 7 days, {span(b.windows.d7)}. Buy Before You Sell is left out.</p>
      <KpiTiles brief={b} />
      <Widget title="Full breakdown" description="Core, BBYS and all-in over 7 days, 14 days and 8 weeks, with funnel rates">
        <KpiMatrix brief={b} />
      </Widget>
      <Widget title="What do these terms mean?">
        <Terms rules={b.rules ?? defaultRules} />
      </Widget>
      <Note>
        7d {span(b.windows.d7)} · 14d {span(b.windows.d14)} · 8w {span(b.windows.baseline)}. *Revenue, revenue per lead and
        ROAS stop two days earlier (7d {span(b.windows.d7Revenue)}) because newer revenue is still coming in. All-in
        reconciles to the dashboard.
      </Note>
    </div>
  );

  const campaigns = (
    <div className="flex flex-col gap-4">
      <Card flush>
        <CampaignTable brief={b} />
      </Card>
      <Note>
        Status and budgets from Meta. Spend, leads, CPL and ROAS from the sheet. vs acct compares 14d ROAS with the
        account&apos;s own ROAS for the same segment. *ROAS stops two days earlier.
      </Note>
    </div>
  );

  const adSets = (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        {activeAdSets} of {plural(allAdSets.length, "ad set")} active. {gates.eligible} of{" "}
        {plural(gates.candidates, "raise candidate")} ready.
        {gates.heldBy[0] ? ` Biggest hold-up: ${gates.heldBy[0].gate}.` : ""}
      </p>
      {b.adSetsAndCreatives.groups.map((group) => {
        const groupCalls = group.adSets.filter((a) => a.recommendation).length;
        const active = group.adSets.filter((a) => a.status === "ACTIVE").length;
        return (
          <Widget
            key={group.campaignId}
            title={group.campaignName}
            description={`${active} of ${plural(group.adSets.length, "ad set")} active`}
            facts={groupCalls > 0 ? <Badge tone="accent">{plural(groupCalls, "call")}</Badge> : null}
          >
            <AdSetTable brief={b} adSets={group.adSets} />
          </Widget>
        );
      })}
      <Note>
        Ad sets with a budget call come first. Off ad sets that still spent this window are dimmed. Spend, leads, CPL and
        ROAS from the sheet; status, budgets, hook and hold from Meta. *ROAS stops two days earlier.
      </Note>
    </div>
  );

  const newCreatives = (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">Ads created in the last 7 days.</p>
      <Card flush={creatives.length > 0}>
        {creatives.length === 0 ? (
          <p className="text-sm text-muted">No new ads this week.</p>
        ) : (
          <CreativeTable creatives={creatives} />
        )}
      </Card>
      <Note>Spend, leads and CPL from the sheet. Status, hook and hold from Meta.</Note>
    </div>
  );

  return (
    <>
      <PageHeader
        eyebrow={`${longDay(chosen.day)}${isLatest ? " · Latest brief" : ""}`}
        title={b.account.name ?? row.clientName}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-2">
            Data through {longDay(b.asOf)} · Ran {ranAt}
            {statusBadge}
            {row.notified ? <Badge tone="info">Sent to Slack</Badge> : null}
          </span>
        }
        aside={<DayNav days={dayList} day={chosen.day} />}
      />

      {missed ? (
        <Callout tone="warning" title={`No new brief since ${longDay(chosen.day)}.`}>
          The daily run was missed, so this advice may be out of date.
          {user.role === "super_admin" ? " Check the last cron run in Railway." : ""}
        </Callout>
      ) : null}

      {b.status !== "ok" ? (
        <Callout
          tone={b.status === "failed" ? "critical" : "warning"}
          title={
            b.status === "failed"
              ? "This run did not finish."
              : noSheet
                ? "The Periscope sheet was not read in this run."
                : "Part of this run is missing."
          }
        >
          {noSheet
            ? "Spend, leads, CPL and ROAS come from the sheet, so those columns are empty and there are no budget calls. Meta status, budgets, disapprovals, hook and hold are still current."
            : "The Issues tab says what was missing."}
        </Callout>
      ) : null}

      <BriefTabs
        tabs={[
          { id: "today", label: isLatest ? "Today" : "Advice", count: calls.length, panel: today },
          { id: "performance", label: "Performance", panel: performance },
          { id: "campaigns", label: "Campaigns", panel: campaigns },
          { id: "adsets", label: "Ad sets", panel: adSets },
          { id: "creatives", label: "Creatives", panel: newCreatives },
          {
            id: "issues",
            label: "Issues",
            count: critical + warnings,
            tone: critical > 0 ? "critical" : "warning",
            panel: (
              <Card flush>
                <Blockers blockers={issues} />
              </Card>
            ),
          },
        ]}
      />
    </>
  );
}
