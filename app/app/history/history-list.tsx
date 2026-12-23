"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import type { HistoryCall, HistoryDay } from "@/lib/brief/history";
import type { OutcomeState } from "@/lib/brief/outcomes";
import { CallChip, OutcomeBadge, RepeatBadge } from "../call";
import { longDay, plural, splitName } from "../format";
import { Badge, Card, ghostButton, inputClass } from "../ui";
import { rangeOptions, type Range } from "./range";

const statuses: { id: string; label: string; states: OutcomeState[] | null }[] = [
  { id: "all", label: "All", states: null },
  { id: "not_done", label: "Not done", states: ["not_done"] },
  { id: "done", label: "Done", states: ["done"] },
  { id: "changed", label: "Changed", states: ["changed", "off"] },
  { id: "waiting", label: "Waiting", states: ["waiting"] },
];

const types = [
  { value: "all", label: "All types" },
  { value: "kill", label: "Turn off" },
  { value: "raise", label: "Raise" },
  { value: "trim", label: "Trim" },
];

const inStatus = (call: HistoryCall, id: string) => {
  const states = statuses.find((status) => status.id === id)?.states;
  return !states || states.includes(call.outcome.state);
};

function CallRow({ call }: { call: HistoryCall }) {
  const { title, detail } = splitName(call.name);
  return (
    <li className="grid gap-x-6 gap-y-2 px-5 py-3.5 sm:grid-cols-[170px_minmax(0,1fr)_auto]">
      <div>
        <CallChip rec={call.rec} />
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium text-fg [overflow-wrap:anywhere]">{title}</span>
        {detail ? <span className="text-xs text-subtle [overflow-wrap:anywhere]">{detail}</span> : null}
        <span className="pt-0.5 text-[13px] leading-snug text-muted">{call.rec.reason}</span>
        {call.rec.expect ? (
          <span className="text-[13px] leading-snug text-muted">
            <span className="font-medium text-subtle">What should happen: </span>
            {call.rec.expect}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-start gap-1.5 sm:max-w-[260px] sm:justify-end">
        <RepeatBadge firstDay={call.firstDay} />
        <OutcomeBadge outcome={call.outcome} />
      </div>
    </li>
  );
}

// The range is read on the server. Type, status and search filter what is already here, so they are instant.
// All of it lives in the URL, so a filtered view can be reloaded or shared.
export function HistoryList({ days, range, from, to }: { days: HistoryDay[]; range: Range; from: string; to: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(params.get("q") ?? "");

  const type = types.find((option) => option.value === params.get("type"))?.value ?? "all";
  const status = statuses.find((option) => option.id === params.get("status"))?.id ?? "all";

  const url = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  };
  const filter = (changes: Record<string, string | null>) => window.history.replaceState(null, "", url(changes));
  const load = (changes: Record<string, string | null>) =>
    startTransition(() => router.push(url(changes), { scroll: false }));

  const needle = search.trim().toLowerCase();
  const matching = days.map((day) => ({
    ...day,
    calls: day.calls.filter(
      (call) => (type === "all" || call.rec.action === type) && (!needle || call.name.toLowerCase().includes(needle)),
    ),
  }));
  const pool = matching.flatMap((day) => day.calls);
  const filtered = type !== "all" || status !== "all" || needle !== "";
  const shown = matching
    .map((day) => ({ ...day, calls: day.calls.filter((call) => inStatus(call, status)) }))
    // A day without calls still says so, unless a filter is what emptied it.
    .filter((day) => day.calls.length > 0 || !filtered);

  const checked = pool.filter((call) => call.outcome.state !== "waiting").length;
  const done = pool.filter((call) => call.outcome.state === "done").length;

  const clear = () => {
    setSearch("");
    filter({ type: null, status: null, q: null });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Search ad sets"
          placeholder="Search ad sets"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            filter({ q: event.target.value.trim() || null });
          }}
          className={`${inputClass} w-full sm:w-64`}
        />
        <select
          aria-label="Type"
          value={type}
          onChange={(event) => filter({ type: event.target.value === "all" ? null : event.target.value })}
          className={`${inputClass} flex-1 sm:flex-none`}
        >
          {types.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Date range"
          value={range}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.value;
            load(next === "custom" ? { range: next, from, to } : { range: next === "30" ? null : next, from: null, to: null });
          }}
          className={`${inputClass} flex-1 sm:flex-none`}
        >
          {rangeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {range === "custom" ? (
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input
              type="date"
              aria-label="From date"
              value={from}
              max={to}
              onChange={(event) => event.target.value && load({ from: event.target.value })}
              className={`${inputClass} min-w-0 flex-1`}
            />
            <span className="text-sm text-subtle">to</span>
            <input
              type="date"
              aria-label="To date"
              value={to}
              min={from}
              onChange={(event) => event.target.value && load({ to: event.target.value })}
              className={`${inputClass} min-w-0 flex-1`}
            />
          </div>
        ) : null}
        {filtered ? (
          <button type="button" onClick={clear} className={ghostButton}>
            Clear filters
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line">
        <div role="group" aria-label="Status" className="-mx-5 flex gap-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
          {statuses.map((option) => {
            const on = option.id === status;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={on}
                onClick={() => filter({ status: option.id === "all" ? null : option.id })}
                className={`flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-sm transition-colors focus-visible:-outline-offset-2 ${
                  on ? "border-fg font-medium text-fg" : "border-transparent text-muted hover:text-fg"
                }`}
              >
                {option.label}
                <span className="text-xs tabular-nums text-subtle">{pool.filter((call) => inStatus(call, option.id)).length}</span>
              </button>
            );
          })}
        </div>
        <p aria-live="polite" className="pb-2.5 text-[13px] text-muted sm:pb-0">
          {checked > 0 ? `${done} of ${checked} checked are done` : "Nothing checked yet"}
        </p>
      </div>

      <div aria-busy={pending} className={`flex flex-col gap-4 transition-opacity ${pending ? "opacity-60" : ""}`}>
        {shown.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">{filtered ? "Nothing matches these filters." : "No briefs in these dates."}</p>
          </Card>
        ) : null}
        {shown.map((day) => (
          <Card
            key={day.day}
            title={
              <span className="flex flex-wrap items-center gap-2">
                {longDay(day.day)}
                {day.status === "partial" ? <Badge tone="warning">Partial run</Badge> : null}
                {day.status === "failed" ? <Badge tone="critical">Failed run</Badge> : null}
              </span>
            }
            description={
              [plural(day.calls.length, "recommendation"), day.critical > 0 ? plural(day.critical, "critical issue") : null].filter(Boolean).join(" · ")
            }
            action={
              <Link href={`/app?date=${day.day}`} className={ghostButton}>
                Open brief
              </Link>
            }
            flush
          >
            {day.calls.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted">No budget changes were recommended.</p>
            ) : (
              <ul className="divide-y divide-line">
                {day.calls.map((call) => (
                  <CallRow key={call.key} call={call} />
                ))}
              </ul>
            )}
          </Card>
        ))}
        <p className="text-xs leading-relaxed text-subtle">
          Each recommendation is checked against Meta in the next brief. Waiting means that brief has not run yet. Dates follow the ad
          account&apos;s timezone.
        </p>
      </div>
    </div>
  );
}
