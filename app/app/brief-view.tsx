import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { readSession, sessionCookie } from "@/lib/auth";
import { latestBrief } from "@/lib/brief/store";
import type { AdSetRow, Blocker, Brief, CampaignRow, Kpi, Recommendation } from "@/lib/brief/schema";
import { findUser } from "@/lib/users";

// Renders the latest saved brief. brief_state is never shown here.

const dash = "–";

function money(value: number | null | undefined, cents = false) {
  if (value === null || value === undefined) return dash;
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  })}`;
}

function count(value: number | null | undefined) {
  return value === null || value === undefined ? dash : value.toLocaleString("en-US");
}

function roas(value: number | null | undefined) {
  return value === null || value === undefined ? dash : value.toFixed(2);
}

function times(value: number | null | undefined) {
  return value === null || value === undefined ? dash : `${value.toFixed(2)}x`;
}

function pct(value: number | null | undefined) {
  return value === null || value === undefined ? dash : `${(value * 100).toFixed(1)}%`;
}

function day(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function span(range: { start: string; end: string }) {
  return `${day(range.start)} – ${day(range.end)}`;
}

function budget(daily: number | null, lifetime: number | null, fallback: string) {
  if (daily) return `${money(daily)}/day`;
  if (lifetime) return `${money(lifetime)} total`;
  return fallback;
}

function vsTone(value: number | null | undefined, higherIsBetter: boolean) {
  if (value === null || value === undefined) return "";
  const good = higherIsBetter ? value > 1 : value < 1;
  return good ? "text-emerald-400" : "text-amber-400";
}

function Call({ rec }: { rec: Recommendation | null }) {
  if (!rec) return <span className="text-zinc-600">{dash}</span>;
  const label =
    rec.action === "kill"
      ? "Kill"
      : `${rec.action === "raise" ? "Raise" : "Trim"} ${money(rec.budgetFrom)} → ${money(rec.budgetTo)}`;
  return (
    <span className="flex flex-col gap-0.5">
      <strong className={rec.action === "raise" ? "text-emerald-300" : "text-amber-300"}>{label}</strong>
      <span className="max-w-xs text-xs text-zinc-500">{rec.reason}</span>
    </span>
  );
}

function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-800">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="bg-zinc-900/60 text-xs text-zinc-400">
          <tr>
            {head.map((cell, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800/70">{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`whitespace-nowrap px-3 py-2 align-top ${className}`}>{children}</td>;
}

function Section({ n, title, children, note }: { n: number; title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-base font-medium">
        <span className="text-zinc-500">{n}.</span> {title}
      </h3>
      {children}
      {note ? <p className="text-xs text-zinc-500">{note}</p> : null}
    </section>
  );
}

function Tag({ children, tone = "zinc" }: { children: ReactNode; tone?: "zinc" | "amber" | "red" | "sky" }) {
  const tones = {
    zinc: "border-zinc-700 text-zinc-400",
    amber: "border-amber-700/60 text-amber-300",
    red: "border-red-700/60 text-red-300",
    sky: "border-sky-700/60 text-sky-300",
  };
  return <span className={`rounded border px-1.5 py-px text-[11px] ${tones[tone]}`}>{children}</span>;
}

function AccountKpis({ brief }: { brief: Brief }) {
  const kpis = brief.accountKpis;
  if (!kpis) return <p className="text-sm text-zinc-500">No sheet numbers this run. See blockers.</p>;

  const columns = (["7d", "14d", "8w"] as const).flatMap((window) =>
    (["core", "bbys", "allIn"] as const).map((segment) => ({
      window,
      segment,
      kpi: kpis.rows.find((r) => r.window === window && r.segment === segment)?.kpi ?? null,
    })),
  );
  const funnelLabels = columns[0]?.kpi?.funnel.map((f) => f.label) ?? [];
  const metrics: { label: string; show: (k: Kpi) => string }[] = [
    { label: "Spend", show: (k) => money(k.spend) },
    { label: "Leads", show: (k) => count(k.leads) },
    { label: "CPL", show: (k) => money(k.cpl, true) },
    { label: "Revenue*", show: (k) => money(k.revenue) },
    { label: "RPL*", show: (k) => money(k.rpl, true) },
    { label: "ROAS*", show: (k) => roas(k.roas) },
    ...funnelLabels.map((label) => ({
      label,
      show: (k: Kpi) => pct(k.funnel.find((f) => f.label === label)?.value),
    })),
  ];
  const segmentName = { core: "Core", bbys: "BBYS", allIn: "All-in" };

  return (
    <Table
      head={[
        "",
        ...columns.map((c) => (
          <span key={`${c.window}-${c.segment}`}>
            {c.window} {segmentName[c.segment]}
          </span>
        )),
      ]}
    >
      {metrics.map((metric) => (
        <tr key={metric.label}>
          <Td className="text-zinc-400">{metric.label}</Td>
          {columns.map((c) => (
            <Td
              key={`${c.window}-${c.segment}`}
              className={`${c.segment === "allIn" ? "font-semibold" : ""} ${c.window === "8w" ? "text-zinc-400" : ""}`}
            >
              {c.kpi ? metric.show(c.kpi) : dash}
            </Td>
          ))}
        </tr>
      ))}
    </Table>
  );
}

function segmentRoas(brief: Brief, window: "7d" | "14d", bbys: boolean) {
  return (
    brief.accountKpis?.rows.find((r) => r.window === window && r.segment === (bbys ? "bbys" : "core"))?.kpi.roas ??
    null
  );
}

function CampaignTable({ brief, window }: { brief: Brief; window: "7d" | "14d" }) {
  const rows = brief.campaigns;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-zinc-400">
        {window} · {span(window === "7d" ? brief.windows.d7 : brief.windows.d14)}
      </p>
      <Table head={["Campaign", "Status", "Budget", "Spend", "Leads", "CPL", "ROAS*", "vs account", "Call"]}>
        {rows.map((c: CampaignRow) => {
          const k = window === "7d" ? c.d7 : c.d14;
          const acct = segmentRoas(brief, window, c.bbys);
          const vs = k.roas !== null && acct ? k.roas / acct : null;
          return (
            <tr key={c.id}>
              <Td className="max-w-sm whitespace-normal">
                {c.name} {c.bbys ? <Tag tone="sky">BBYS</Tag> : null}
              </Td>
              <Td className="text-zinc-400">{c.status ?? dash}</Td>
              <Td>{budget(c.dailyBudget, c.lifetimeBudget, "Ad set budgets")}</Td>
              <Td>{money(k.spend)}</Td>
              <Td>{count(k.leads)}</Td>
              <Td>{money(k.cpl, true)}</Td>
              <Td>{roas(k.roas)}</Td>
              <Td className={vsTone(vs, true)}>{times(vs)}</Td>
              <Td className="whitespace-normal">{window === "14d" ? <Call rec={c.recommendation} /> : null}</Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}

function AdSetTable({ adSets }: { adSets: AdSetRow[] }) {
  return (
    <Table
      head={[
        "Ad set",
        "Status",
        "Budget",
        "7d spend",
        "7d CPL",
        "14d CPL",
        "14d ROAS*",
        "ROAS vs acct",
        "8w CPL",
        "Hook",
        "Hold",
        "Life leads",
        "Call",
      ]}
    >
      {adSets.map((a) => (
        <tr key={a.id}>
          <Td className="min-w-64 max-w-sm whitespace-normal">
            <span className="flex flex-wrap items-center gap-1.5">
              <span>{a.name}</span>
              {a.bbys ? <Tag tone="sky">BBYS</Tag> : null}
              {a.isNew ? <Tag>{`new · ${a.ageDays}d`}</Tag> : null}
              {a.killGate ? <Tag tone="red">{a.killGate === "gate1" ? "Gate 1" : "Gate 2"}</Tag> : null}
            </span>
          </Td>
          <Td className="text-zinc-400">
            <span className="flex flex-col">
              <span>{a.status ?? dash}</span>
              {a.learningStage ? (
                <span className="text-xs text-zinc-500">
                  {a.learningStage === "FAIL" ? "Learning limited" : a.learningStage.toLowerCase()}
                </span>
              ) : null}
            </span>
          </Td>
          <Td>{a.budgetOwner === "adset" ? budget(a.dailyBudget, a.lifetimeBudget, dash) : <span className="text-zinc-500">CBO</span>}</Td>
          <Td>{money(a.d7.spend)}</Td>
          <Td>{money(a.d7.cpl, true)}</Td>
          <Td>{money(a.d14.cpl, true)}</Td>
          <Td>{roas(a.d14.roas)}</Td>
          <Td className={vsTone(a.checks?.roasVsAccount, true)}>{times(a.checks?.roasVsAccount)}</Td>
          <Td className="text-zinc-400">{money(a.baseline.cpl, true)}</Td>
          <Td>{pct(a.hookRate)}</Td>
          <Td>{pct(a.holdRate)}</Td>
          <Td>{a.checks ? count(a.checks.lifetimeLeads) : dash}</Td>
          <Td className="whitespace-normal">
            <Call rec={a.recommendation} />
          </Td>
        </tr>
      ))}
    </Table>
  );
}

const severityOrder: Record<Blocker["severity"], number> = { critical: 0, warning: 1, info: 2 };
const severityDot: Record<Blocker["severity"], string> = {
  critical: "bg-red-500",
  warning: "bg-amber-400",
  info: "bg-zinc-500",
};

export async function LatestBrief() {
  const jar = await cookies();
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  if (!email || !(await findUser(email))) return null;

  const row = await latestBrief();
  if (!row) {
    return (
      <section className="rounded-lg border border-zinc-800 px-4 py-6 text-sm text-zinc-400">
        No brief yet. The morning job saves one here each day.
      </section>
    );
  }
  if (!row.brief) {
    return (
      <section className="rounded-lg border border-zinc-800 px-4 py-6 text-sm text-zinc-400">
        The latest brief was saved in an older format and cannot be shown. The next run will replace it.
      </section>
    );
  }

  const b = row.brief;
  const ranAt = row.ranAt.toLocaleString("en-US", {
    timeZone: b.account.timezone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const blockers = [...b.blockers].sort((x, y) => severityOrder[x.severity] - severityOrder[y.severity]);
  const gates = b.adSetsAndCreatives.raiseGates;

  return (
    <article className="flex flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-zinc-800 pb-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-zinc-500">{b.account.name ?? row.clientName}</p>
          <h2 className="text-xl font-semibold">Brief for {day(b.asOf)}</h2>
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          {b.status !== "ok" ? <Tag tone={b.status === "failed" ? "red" : "amber"}>{b.status}</Tag> : null}
          <span>Ran {ranAt}</span>
          <span>· {row.notified ? "Sent to Slack" : b.notify ? "Needs a person, Slack not sent" : "Quiet morning"}</span>
        </div>
      </header>

      <Section
        n={1}
        title="Account KPIs"
        note={`7d ${span(b.windows.d7)}, 14d ${span(b.windows.d14)}, 8w ${span(b.windows.baseline)}. *Revenue, RPL and ROAS stop two days earlier (7d ${span(
          b.windows.d7Revenue,
        )}). Core leaves out Buy Before You Sell. Funnel rates come from the sheet.`}
      >
        <AccountKpis brief={b} />
      </Section>

      <Section n={2} title="Campaigns" note="Budgets and status are from Meta. Everything else is from the sheet.">
        <CampaignTable brief={b} window="7d" />
        <CampaignTable brief={b} window="14d" />
      </Section>

      <Section
        n={3}
        title="Ad sets and new creatives"
        note="ROAS vs account is 14d, against the same segment. Hook is 3-second plays over impressions, hold is ThruPlays over impressions, both from Meta for the last 7 days."
      >
        <p className="text-sm text-zinc-400">
          {gates.candidates === 0
            ? "No ad set is beating account ROAS right now."
            : `${gates.candidates} raise candidate${gates.candidates > 1 ? "s" : ""}, ${gates.eligible} cleared every gate.${
                gates.heldBy[0] ? ` Most held by: ${gates.heldBy[0].gate} (${gates.heldBy[0].count}).` : ""
              }`}
        </p>
        {b.adSetsAndCreatives.groups.map((group) => (
          <div key={group.campaignId} className="flex flex-col gap-2">
            <p className="text-sm font-medium text-zinc-300">{group.campaignName}</p>
            <AdSetTable adSets={group.adSets} />
          </div>
        ))}
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-zinc-300">New creatives (last 7 days)</p>
          {b.adSetsAndCreatives.newCreatives.length === 0 ? (
            <p className="text-sm text-zinc-500">None.</p>
          ) : (
            <Table head={["Ad", "Ad set", "Created", "Status", "7d spend", "Leads", "CPL", "Hook", "Hold", "Issue"]}>
              {b.adSetsAndCreatives.newCreatives.map((ad) => (
                <tr key={ad.id}>
                  <Td className="max-w-xs whitespace-normal">{ad.name}</Td>
                  <Td className="max-w-xs whitespace-normal text-zinc-400">{ad.adSetName ?? ad.adSetId}</Td>
                  <Td>{day(ad.createdOn)}</Td>
                  <Td className={ad.status === "DISAPPROVED" ? "text-red-300" : "text-zinc-400"}>{ad.status}</Td>
                  <Td>{money(ad.spend)}</Td>
                  <Td>{count(ad.leads)}</Td>
                  <Td>{money(ad.cpl, true)}</Td>
                  <Td>{pct(ad.hookRate)}</Td>
                  <Td>{pct(ad.holdRate)}</Td>
                  <Td className="max-w-xs whitespace-normal text-xs text-zinc-400">{ad.disapproval ?? ""}</Td>
                </tr>
              ))}
            </Table>
          )}
        </div>
      </Section>

      <Section n={4} title="Errors and blockers">
        {blockers.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing blocking.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {blockers.map((blocker, i) => (
              <li key={i} className="flex gap-3">
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${severityDot[blocker.severity]}`} />
                <span className={blocker.severity === "info" ? "text-zinc-400" : ""}>{blocker.text}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section n={5} title="Summary">
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed">
          {b.bullets.map((bullet, i) => (
            <li key={i}>{bullet}</li>
          ))}
        </ul>
      </Section>
    </article>
  );
}
