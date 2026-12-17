import type { ReactNode } from "react";
import { latestBrief } from "@/lib/brief/store";
import type { AdSetRow, Blocker, Brief, CampaignRow, CreativeRow, Kpi, Recommendation } from "@/lib/brief/schema";
import { currentUser } from "./current-user";
import { Badge, Callout, Card, PageHeader, StatusIcon } from "./ui";

// The latest saved brief. brief_state is never shown.
// Money numbers are from the Periscope sheet. Status, budgets, learning, hook and hold are from Meta.

const dash = "—";

// ---------- formatting ----------

function money(value: number | null | undefined, cents = false) {
  if (value === null || value === undefined) return dash;
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  })}`;
}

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

function shortDay(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function longDay(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function span(range: { start: string; end: string }) {
  return `${shortDay(range.start)} – ${shortDay(range.end)}`;
}

// Ad set names carry the creative in brackets: "US_TopPerformers_18+_M/F_P - [LowballOffersV5]".
// Show that part first and keep the full name underneath so it still matches Ads Manager.
function splitName(name: string) {
  const parts = [...name.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]).filter((part) => !part.includes("."));
  const title = parts.at(-1);
  if (!title) return { title: name, detail: null };
  return { title, detail: name };
}

// ---------- small pieces ----------

function Name({ name, tags }: { name: string; tags?: ReactNode }) {
  const { title, detail } = splitName(name);
  return (
    <div className="flex w-[215px] flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-zinc-100 [overflow-wrap:anywhere]">{title}</span>
        {tags}
      </div>
      {detail ? <span className="text-[11px] leading-snug text-zinc-500 [overflow-wrap:anywhere]">{detail}</span> : null}
    </div>
  );
}

function Status({ status, learning }: { status: string | null; learning?: string | null }) {
  const map: Record<string, { label: string; dot: string }> = {
    ACTIVE: { label: "Active", dot: "bg-emerald-400" },
    NOT_ACTIVE: { label: "Off", dot: "bg-zinc-600" },
    WITH_ISSUES: { label: "Issues", dot: "bg-amber-400" },
    DISAPPROVED: { label: "Disapproved", dot: "bg-red-500" },
    PENDING_REVIEW: { label: "In review", dot: "bg-sky-400" },
    IN_PROCESS: { label: "Processing", dot: "bg-sky-400" },
  };
  const s = status ? (map[status] ?? { label: status.toLowerCase().replaceAll("_", " "), dot: "bg-zinc-500" }) : null;
  const learningLabel =
    learning === "FAIL" ? "Learning limited" : learning === "LEARNING" ? "Learning" : null;

  return (
    <div className="flex flex-col gap-0.5">
      <span className="inline-flex items-center gap-1.5 text-zinc-300">
        <span className={`size-1.5 rounded-full ${s?.dot ?? "bg-zinc-700"}`} />
        {s?.label ?? dash}
      </span>
      {learningLabel ? <span className="text-[11px] text-zinc-500">{learningLabel}</span> : null}
    </div>
  );
}

function VsAccount({ value }: { value: number | null }) {
  if (value === null) return <span className="text-zinc-600">{dash}</span>;
  const change = (value - 1) * 100;
  if (Math.abs(change) < 0.5) return <span className="text-zinc-400">even</span>;
  return (
    <span className={change > 0 ? "text-emerald-400" : "text-amber-400"}>
      {change > 0 ? "+" : "−"}
      {Math.abs(change).toFixed(0)}%
    </span>
  );
}

function CallChip({ rec }: { rec: Recommendation }) {
  const style = {
    raise: { label: "Raise", tone: "text-emerald-300 border-emerald-800/70 bg-emerald-950/60", arrow: "↑" },
    trim: { label: "Trim", tone: "text-amber-300 border-amber-800/70 bg-amber-950/50", arrow: "↓" },
    kill: { label: "Kill", tone: "text-red-300 border-red-800/70 bg-red-950/50", arrow: "✕" },
  }[rec.action];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-semibold ${style.tone}`}>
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

function Call({ rec }: { rec: Recommendation | null }) {
  if (!rec) return <span className="text-zinc-600">{dash}</span>;
  return (
    <div className="flex w-[200px] flex-col items-start gap-1.5">
      <CallChip rec={rec} />
      <span className="text-[11px] leading-snug text-zinc-400">{rec.reason}</span>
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
  if (change === null) return <span className="text-zinc-500">No comparison</span>;
  const diff = (change - 1) * 100;
  const flat = Math.abs(diff) < 0.5;
  const tone =
    flat || upIsGood === null ? "text-zinc-400" : diff > 0 === upIsGood ? "text-emerald-400" : "text-amber-400";
  return (
    <span className={tone}>
      {flat ? "—" : diff > 0 ? "▲" : "▼"} {Math.abs(diff).toFixed(1)}%{" "}
      <span className="text-zinc-500">{label}</span>
    </span>
  );
}

// ---------- table scaffolding ----------

const th = "px-2.5 py-2.5 [&:not(.text-left):not(.text-center)]:text-right text-[11px] font-medium uppercase tracking-wider text-zinc-500 whitespace-nowrap";
// Cells stay on one line unless they carry the "wrap" class (names, calls, issues).
const td = "px-2.5 py-3 [&:not(.text-left)]:text-right align-top tabular-nums text-zinc-200 [&:not(.wrap)]:whitespace-nowrap";
const stickyTh = "sticky left-0 z-10 bg-[#0f0f11] text-left";
const stickyTd = "sticky left-0 z-10 bg-[#0f0f11] text-left group-hover:bg-[#141417]";

function Scroll({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">{children}</table>
    </div>
  );
}

function Row({ children, dim = false }: { children: ReactNode; dim?: boolean }) {
  return (
    <tr className={`group border-t border-zinc-800/70 transition-colors hover:bg-[#141417] ${dim ? "opacity-50" : ""}`}>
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
      label: "CPL",
      value: money(d7.cpl, true),
      delta: <Delta now={d7.cpl} before={d14.cpl} label="vs 14d" upIsGood={false} />,
      base: `8w baseline ${money(w8.cpl, true)}`,
    },
    {
      label: "ROAS",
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
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-zinc-800 bg-zinc-800 sm:grid-cols-3 xl:grid-cols-5">
      {tiles.map((tile) => (
        <div key={tile.label} className="flex flex-col gap-1.5 bg-[#0f0f11] px-4 py-4">
          <span className="text-[13px] text-zinc-400">{tile.label}</span>
          <span className="text-[26px] font-semibold leading-none tracking-tight text-zinc-50">{tile.value}</span>
          <span className="text-xs">{tile.delta}</span>
          <span className="text-xs text-zinc-500">{tile.base}</span>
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
      <td className={`${td} ${stickyTd} text-zinc-300`}>
        {label}
        {note ? <span className="text-zinc-500">*</span> : null}
      </td>
      {windows.map((w) =>
        segments.map((s, i) => {
          const k = accountKpi(brief, w.key, s.key);
          return (
            <td
              key={`${w.key}-${s.key}`}
              className={`${td} ${i === 0 ? "border-l border-zinc-800" : ""} ${
                s.key === "allIn" ? "font-semibold text-zinc-50" : ""
              } ${w.key === "8w" ? "text-zinc-400" : ""}`}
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
            <th key={w.key} colSpan={3} className={`${th} border-l border-zinc-800 text-center text-zinc-300`}>
              {w.label}
            </th>
          ))}
        </tr>
        <tr className="border-t border-zinc-800/70">
          {windows.map((w) =>
            segments.map((s, i) => (
              <th key={`${w.key}-${s.key}`} className={`${th} ${i === 0 ? "border-l border-zinc-800" : ""}`}>
                {s.label}
              </th>
            )),
          )}
        </tr>
      </thead>
      <tbody>
        {metrics.map((m) => row(m.label, m.show, m.revenue))}
        {funnelLabels.length > 0 ? (
          <tr className="border-t border-zinc-800">
            <td colSpan={10} className="sticky left-0 bg-[#0f0f11] px-3 pb-1 pt-4 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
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
          <th colSpan={4} className={`${th} border-l border-zinc-800 text-center text-zinc-300`}>
            Last 7 days
          </th>
          <th colSpan={5} className={`${th} border-l border-zinc-800 text-center text-zinc-300`}>
            Last 14 days
          </th>
        </tr>
        <tr className="border-t border-zinc-800/70">
          {["Spend", "Leads", "CPL", "ROAS*"].map((h, i) => (
            <th key={`7-${h}`} className={`${th} ${i === 0 ? "border-l border-zinc-800" : ""}`}>
              {h}
            </th>
          ))}
          {["Spend", "Leads", "CPL", "ROAS*", "vs acct"].map((h, i) => (
            <th key={`14-${h}`} className={`${th} ${i === 0 ? "border-l border-zinc-800" : ""}`}>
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
                <span className="flex flex-col items-end gap-0.5">
                  {money(c.dailyBudget)}/day <span className="text-[11px] text-zinc-500">CBO</span>
                </span>
              ) : c.lifetimeBudget ? (
                `${money(c.lifetimeBudget)} total`
              ) : (
                <span className="text-zinc-500">Ad set level</span>
              )}
            </td>
            <td className={`${td} text-left wrap`}>
              <Call rec={c.recommendation} />
            </td>
            <td className={`${td} border-l border-zinc-800`}>{money(c.d7.spend)}</td>
            <td className={td}>{count(c.d7.leads)}</td>
            <td className={td}>{money(c.d7.cpl, true)}</td>
            <td className={td}>{roas(c.d7.roas)}</td>
            <td className={`${td} border-l border-zinc-800`}>{money(c.d14.spend)}</td>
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
    (a, b) => Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") || (b.d14.spend ?? 0) - (a.d14.spend ?? 0),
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
            <th key={h} className={`${th} ${i === 0 ? "border-l border-zinc-800" : ""}`}>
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
                  <span className="text-zinc-500">CBO</span>
                ) : a.dailyBudget ? (
                  `${money(a.dailyBudget)}/day`
                ) : (
                  `${money(a.lifetimeBudget)} total`
                )}
              </td>
              <td className={`${td} text-left wrap`}>
                <Call rec={a.recommendation} />
              </td>
              <td className={`${td} border-l border-zinc-800`}>{money(a.d14.spend)}</td>
              <td className={td}>{count(a.d14.leads)}</td>
              <td className={td}>{money(a.d7.cpl, true)}</td>
              <td className={td}>{money(a.d14.cpl, true)}</td>
              <td className={td}>{roas(a.d14.roas)}</td>
              <td className={td}>
                <VsAccount value={ratio(a.d14.roas, acct)} />
              </td>
              <td className={`${td} text-zinc-400`}>{money(a.baseline.cpl, true)}</td>
              <td className={td}>
                {a.hookRate === null ? (
                  dash
                ) : (
                  <>
                    {pct(a.hookRate)} <span className="text-zinc-500">/ {pct(a.holdRate)}</span>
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
              <span className="block min-w-[220px] max-w-[320px] font-medium text-zinc-100 [overflow-wrap:anywhere]">
                {ad.name}
              </span>
            </td>
            <td className={`${td} wrap text-left`}>
              <span className="block min-w-[160px] max-w-[240px] text-zinc-400 [overflow-wrap:anywhere]">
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
              <span className="block min-w-[160px] max-w-[240px] text-xs text-red-300/90">{ad.disapproval ?? ""}</span>
            </td>
          </Row>
        ))}
      </tbody>
    </Scroll>
  );
}

const severityMeta: Record<Blocker["severity"], { label: string; icon: "x" | "alert" | "info"; text: string }> = {
  critical: { label: "Critical", icon: "x", text: "text-red-400" },
  warning: { label: "Warning", icon: "alert", text: "text-amber-400" },
  info: { label: "Info", icon: "info", text: "text-zinc-400" },
};

function Blockers({ blockers }: { blockers: Blocker[] }) {
  if (blockers.length === 0) {
    return <p className="px-5 py-5 text-sm text-zinc-400">Nothing blocking.</p>;
  }
  const order: Blocker["severity"][] = ["critical", "warning", "info"];
  return (
    <ul className="divide-y divide-zinc-800/70">
      {order.flatMap((severity) =>
        blockers
          .filter((b) => b.severity === severity)
          .map((b, i) => (
            <li key={`${severity}-${i}`} className="flex gap-3 px-5 py-3.5">
              <StatusIcon kind={severityMeta[severity].icon} className={`mt-0.5 ${severityMeta[severity].text}`} />
              <div className="flex min-w-0 flex-col gap-1">
                <span className={`text-[11px] font-medium uppercase tracking-wider ${severityMeta[severity].text}`}>
                  {severityMeta[severity].label}
                </span>
                <span className="text-sm leading-relaxed text-zinc-200 [overflow-wrap:anywhere]">{b.text}</span>
              </div>
            </li>
          )),
      )}
    </ul>
  );
}

function SectionTitle({ n, children }: { n: number; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid size-5 place-items-center rounded-md bg-zinc-800 text-[11px] font-semibold text-zinc-300">{n}</span>
      {children}
    </span>
  );
}

// ---------- page ----------

export async function LatestBrief() {
  if (!(await currentUser())) return null;

  const row = await latestBrief();
  if (!row || !row.brief) {
    return (
      <>
        <PageHeader title="Morning brief" />
        <Card>
          <p className="text-sm text-zinc-400">
            {row
              ? "The latest brief was saved in an older format. The next morning run will replace it."
              : "No brief yet. The morning job saves one here each day."}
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
  const calls = [
    ...b.campaigns.filter((c) => c.recommendation).map((c) => ({ name: c.name, rec: c.recommendation! })),
    ...allAdSets.filter((a) => a.recommendation).map((a) => ({ name: a.name, rec: a.recommendation! })),
  ];
  const tally = (action: Recommendation["action"]) => calls.filter((c) => c.rec.action === action).length;
  const critical = b.blockers.filter((x) => x.severity === "critical").length;
  const warnings = b.blockers.filter((x) => x.severity === "warning").length;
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
  const slackBadge = row.notified ? (
    <Badge tone="info">Sent to Slack</Badge>
  ) : b.notify ? (
    <Badge>Needs a person · Slack not sent</Badge>
  ) : (
    <Badge>Quiet morning</Badge>
  );

  const nav = [
    { href: "#kpis", label: "Account" },
    { href: "#campaigns", label: "Campaigns" },
    { href: "#adsets", label: "Ad sets" },
    { href: "#creatives", label: "New creatives" },
    { href: "#blockers", label: `Blockers · ${b.blockers.length}` },
    { href: "#summary", label: "Summary" },
  ];

  return (
    <>
      <PageHeader
        eyebrow={b.account.name ?? row.clientName}
        title="Morning brief"
        description={`Data through ${longDay(b.asOf)} · Ran ${ranAt}`}
        aside={
          <>
            {statusBadge}
            {slackBadge}
          </>
        }
      />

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
            : "See Errors and blockers below for what was missing."}
        </Callout>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1 rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-3.5">
          <span className="text-[13px] text-zinc-400">Budget calls today</span>
          <span className="text-2xl font-semibold text-zinc-50">{calls.length}</span>
          <span className="text-xs text-zinc-500">
            {calls.length === 0 ? "Nothing to change" : `${tally("raise")} raise · ${tally("trim")} trim · ${tally("kill")} kill`}
          </span>
        </div>
        <div className="flex flex-col gap-1 rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-3.5">
          <span className="text-[13px] text-zinc-400">Needs attention</span>
          <span className="text-2xl font-semibold text-zinc-50">{critical + warnings}</span>
          <span className="text-xs text-zinc-500">
            <span className={critical ? "text-red-400" : ""}>{critical} critical</span> · {warnings} warnings
          </span>
        </div>
        <div className="flex flex-col gap-1 rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-3.5">
          <span className="text-[13px] text-zinc-400">Raise candidates</span>
          <span className="text-2xl font-semibold text-zinc-50">
            {gates.eligible}
            <span className="text-base font-normal text-zinc-500"> of {gates.candidates} cleared</span>
          </span>
          <span className="truncate text-xs text-zinc-500">
            {gates.heldBy[0] ? `Most held by: ${gates.heldBy[0].gate}` : "No gate held a candidate"}
          </span>
        </div>
      </div>

      <nav className="sticky top-0 z-20 -mx-2 flex gap-1 overflow-x-auto border-b border-zinc-800/80 bg-zinc-950/85 px-2 py-2 backdrop-blur">
        {nav.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] text-zinc-400 transition hover:bg-zinc-800/70 hover:text-zinc-100"
          >
            {item.label}
          </a>
        ))}
      </nav>

      <Card
        id="kpis"
        title={<SectionTitle n={1}>Account KPIs</SectionTitle>}
        description={`Tiles are core, last 7 days (${span(b.windows.d7)}). Core leaves out Buy Before You Sell; all-in reconciles to the dashboard.`}
        flush
      >
        {noSheet ? (
          <p className="px-5 py-5 text-sm text-zinc-400">No sheet numbers in this run.</p>
        ) : (
          <div className="flex flex-col gap-5 p-5">
            <KpiTiles brief={b} />
            <div className="overflow-hidden rounded-xl border border-zinc-800">
              <KpiMatrix brief={b} />
            </div>
            <p className="text-xs leading-relaxed text-zinc-500">
              7d {span(b.windows.d7)} · 14d {span(b.windows.d14)} · 8w {span(b.windows.baseline)}. *Revenue, revenue per
              lead and ROAS stop two days earlier (7d {span(b.windows.d7Revenue)}) because newer revenue is still coming in.
            </p>
          </div>
        )}
      </Card>

      <Card
        id="campaigns"
        title={<SectionTitle n={2}>Campaigns</SectionTitle>}
        description="Status and budgets from Meta. Spend, leads, CPL and ROAS from the sheet. vs acct compares 14d ROAS with the account's own ROAS for the same segment."
        flush
      >
        <CampaignTable brief={b} />
      </Card>

      <section id="adsets" className="flex scroll-mt-20 flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-[15px] font-semibold text-zinc-100">
            <SectionTitle n={3}>Ad sets and new creatives</SectionTitle>
          </h2>
          <p className="text-[13px] text-zinc-400">
            One table per campaign. Hook is 3-second plays over impressions and hold is ThruPlays over impressions, both
            from Meta for the last 7 days. Off ad sets that still spent this window are dimmed.
          </p>
        </div>
        {b.adSetsAndCreatives.groups.map((group) => {
          const groupCalls = group.adSets.filter((a) => a.recommendation).length;
          const active = group.adSets.filter((a) => a.status === "ACTIVE").length;
          return (
            <Card
              key={group.campaignId}
              title={<span className="[overflow-wrap:anywhere]">{group.campaignName}</span>}
              description={`${active} active of ${group.adSets.length} ad sets`}
              action={groupCalls > 0 ? <Badge tone="accent">{groupCalls} calls</Badge> : null}
              flush
            >
              <AdSetTable brief={b} adSets={group.adSets} />
            </Card>
          );
        })}
        <Card
          id="creatives"
          title="New creatives"
          description="Ads created in the last 7 days. Spend, leads and CPL from the sheet; status, hook and hold from Meta."
          flush
        >
          {b.adSetsAndCreatives.newCreatives.length === 0 ? (
            <p className="px-5 py-5 text-sm text-zinc-400">No new ads this week.</p>
          ) : (
            <CreativeTable creatives={b.adSetsAndCreatives.newCreatives} />
          )}
        </Card>
      </section>

      <Card id="blockers" title={<SectionTitle n={4}>Errors and blockers</SectionTitle>} flush>
        <Blockers blockers={b.blockers} />
      </Card>

      <Card id="summary" title={<SectionTitle n={5}>Summary</SectionTitle>} flush>
        <div className="grid gap-0 lg:grid-cols-[1.2fr_1fr]">
          <ol className="flex flex-col gap-3 px-5 py-5">
            {b.bullets.map((bullet, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-zinc-100">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-zinc-800 text-[11px] font-semibold text-zinc-400">
                  {i + 1}
                </span>
                <span>{bullet}</span>
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-3 border-t border-zinc-800 px-5 py-5 lg:border-l lg:border-t-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Calls to make</p>
            {calls.length === 0 ? (
              <p className="text-sm text-zinc-400">No budget changes today.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {calls.map((call, i) => (
                  <li key={i} className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <CallChip rec={call.rec} />
                      <span className="text-sm font-medium text-zinc-100 [overflow-wrap:anywhere]">
                        {splitName(call.name).title}
                      </span>
                    </div>
                    <span className="text-xs leading-snug text-zinc-400">{call.rec.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>
    </>
  );
}
