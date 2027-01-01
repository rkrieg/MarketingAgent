import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  activityActions,
  activityPeople,
  activitySources,
  KEEP_DAYS,
  listActivity,
  type ActivityAction,
  type ActivityRow,
  type ActivitySource,
} from "@/lib/activity";
import { currentUser } from "../current-user";
import { Badge, Card, ghostButton, inputClass, PageHeader, primaryButton } from "../ui";
import { LocalTime } from "./local-time";

export const metadata: Metadata = { title: "Activity · Maestro" };

type Query = Promise<Record<string, string | string[] | undefined>>;

const PAGE = 100;

const ranges = {
  all: { label: "Any time", days: null },
  day: { label: "Last 24 hours", days: 1 },
  week: { label: "Last 7 days", days: 7 },
  month: { label: "Last 30 days", days: 30 },
} as const;
type Range = keyof typeof ranges;

const sourceLabel: Record<ActivitySource, string> = { web: "App", claude: "Claude", extension: "Extension", slack: "Slack" };
const sourceTone = { web: "neutral", claude: "accent", extension: "info", slack: "good" } as const;

const one = (value: string | string[] | undefined) => (typeof value === "string" && value ? value : null);

function who(row: ActivityRow) {
  if (row.email) return row.email;
  const slack = (row.detail?.slack as { name?: string } | undefined)?.name;
  return slack ? `${slack} (Slack)` : "Unknown";
}

function More({ row }: { row: ActivityRow }) {
  const parts: [string, unknown][] = [
    ["Details", row.detail],
    ["Browser says", row.client],
    ["User agent", row.userAgent],
    ["Headers", row.headers],
  ];
  const shown = parts.filter(([, value]) => value && (typeof value !== "object" || Object.keys(value).length > 0));
  if (shown.length === 0) return null;
  return (
    <details className="col-span-full">
      <summary className="w-fit cursor-pointer text-xs text-subtle hover:text-fg">More</summary>
      <div className="mt-2 grid gap-2">
        {shown.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1">
            <span className="text-xs font-medium text-subtle">{label}</span>
            <pre className="overflow-x-auto rounded-lg bg-raised p-2 text-xs text-body [overflow-wrap:anywhere] whitespace-pre-wrap">
              {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
            </pre>
          </div>
        ))}
      </div>
    </details>
  );
}

function Row({ row }: { row: ActivityRow }) {
  const device = [row.browser, row.os, row.device].filter(Boolean).join(" · ");
  const place = (row.client?.timeZone as string | undefined) ?? null;
  return (
    <li className="grid gap-x-6 gap-y-1 px-4 py-4 sm:grid-cols-[176px_minmax(0,1fr)_auto] sm:px-6">
      <span className="text-sm text-muted">
        <LocalTime iso={row.at.toISOString()} />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-sm text-fg [overflow-wrap:anywhere]">
          <span className="font-medium">{who(row)}</span> · {activityActions[row.action as ActivityAction] ?? row.action}
        </span>
        {row.target ? <span className="text-sm text-muted [overflow-wrap:anywhere]">{row.target}</span> : null}
        <span className="text-xs text-subtle [overflow-wrap:anywhere]">
          {[device, row.ip, place].filter(Boolean).join(" · ") || "No device info"}
        </span>
      </div>
      <div className="flex items-start sm:justify-end">
        <Badge tone={sourceTone[row.source as ActivitySource] ?? "neutral"}>{sourceLabel[row.source as ActivitySource] ?? row.source}</Badge>
      </div>
      <More row={row} />
    </li>
  );
}

async function Activity({ searchParams }: { searchParams: Query }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role !== "super_admin") redirect("/app");

  const query = await searchParams;
  const person = one(query.person);
  const actionParam = one(query.action);
  const action = actionParam && actionParam in activityActions ? actionParam : null;
  const sourceParam = one(query.source);
  const source = sourceParam && (activitySources as string[]).includes(sourceParam) ? sourceParam : null;
  const rangeParam = one(query.range);
  const range: Range = rangeParam && rangeParam in ranges ? (rangeParam as Range) : "all";
  const beforeParam = one(query.before);
  const before = beforeParam && !Number.isNaN(Date.parse(beforeParam)) ? new Date(beforeParam) : null;

  const [rows, people] = await Promise.all([
    listActivity({ email: person, action, source, sinceDays: ranges[range].days, before, limit: PAGE + 1 }),
    activityPeople(),
  ]);
  const page = rows.slice(0, PAGE);
  const more = rows.length > PAGE;

  const keep = new URLSearchParams();
  if (person) keep.set("person", person);
  if (action) keep.set("action", action);
  if (source) keep.set("source", source);
  if (range !== "all") keep.set("range", range);
  const older = new URLSearchParams(keep);
  if (page.length) older.set("before", page.at(-1)!.at.toISOString());
  const filtered = keep.size > 0;

  return (
    <>
      <form method="get" className="glass flex flex-wrap items-end gap-2 rounded-2xl p-4">
        <select name="person" defaultValue={person ?? ""} className={inputClass} aria-label="Person">
          <option value="">Everyone</option>
          {people.map((email) => (
            <option key={email} value={email}>
              {email}
            </option>
          ))}
        </select>
        <select name="action" defaultValue={action ?? ""} className={inputClass} aria-label="What">
          <option value="">Everything</option>
          {Object.entries(activityActions).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <select name="source" defaultValue={source ?? ""} className={inputClass} aria-label="From">
          <option value="">From anywhere</option>
          {activitySources.map((id) => (
            <option key={id} value={id}>
              {sourceLabel[id]}
            </option>
          ))}
        </select>
        <select name="range" defaultValue={range} className={inputClass} aria-label="When">
          {Object.entries(ranges).map(([id, r]) => (
            <option key={id} value={id}>
              {r.label}
            </option>
          ))}
        </select>
        <button type="submit" className={primaryButton}>
          Filter
        </button>
        {filtered || before ? (
          <Link href="/app/activity" className={`${ghostButton} h-10`}>
            Clear
          </Link>
        ) : null}
      </form>

      <Card flush still>
        {page.length === 0 ? (
          <p className="p-4 text-sm text-muted sm:p-6">{filtered || before ? "Nothing matches these filters." : "Nothing recorded yet."}</p>
        ) : (
          <ul className="divide-y divide-line">
            {page.map((row) => (
              <Row key={row.id} row={row} />
            ))}
          </ul>
        )}
      </Card>

      {more || before ? (
        <div className="flex gap-2">
          {before ? (
            <Link href={`/app/activity${keep.size ? `?${keep}` : ""}`} className={ghostButton}>
              Newest
            </Link>
          ) : null}
          {more ? (
            <Link href={`/app/activity?${older}`} className={ghostButton}>
              Older
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function Skeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-4">
      <div className="h-20 rounded-2xl bg-raised" />
      <div className="h-96 rounded-2xl bg-raised" />
    </div>
  );
}

export default function ActivityPage({ searchParams }: { searchParams: Query }) {
  return (
    <>
      <PageHeader
        title="Activity"
        description={`What everyone does in Maestro: in the app, in Claude, in the extension and in Slack, with the device and IP address. Kept for ${KEEP_DAYS} days. Only super admins see this page.`}
      />
      <Suspense fallback={<Skeleton />}>
        <Activity searchParams={searchParams} />
      </Suspense>
    </>
  );
}
