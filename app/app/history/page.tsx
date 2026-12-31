import type { Metadata } from "next";
import { Suspense } from "react";
import { addDays, dayIn } from "@/lib/brief/dates";
import { listBriefDays, loadHistory } from "@/lib/brief/history";
import { currentUser } from "../current-user";
import { isDay } from "../format";
import { Card, PageHeader } from "../ui";
import { HistoryList } from "./history-list";
import { rangeDays, readRange } from "./range";

export const metadata: Metadata = { title: "History · Maestro" };

type Query = Promise<Record<string, string | string[] | undefined>>;

async function History({ searchParams }: { searchParams: Query }) {
  if (!(await currentUser())) return null;

  const query = await searchParams;
  const range = readRange(query.range);
  const days = await listBriefDays();
  if (days.length === 0) {
    return (
      <Card>
        <p className="text-sm text-muted">No briefs yet. Once the daily run saves one, its advice shows up here.</p>
      </Card>
    );
  }

  const today = dayIn(days[0].timezone);
  const length = range === "custom" ? null : rangeDays[range];
  const from = range === "custom" ? (isDay(query.from) ? query.from : null) : length ? addDays(today, -(length - 1)) : null;
  const to = range === "custom" && isDay(query.to) ? query.to : null;

  return (
    <HistoryList
      days={await loadHistory(from, to)}
      range={range}
      from={from ?? days.at(-1)!.day}
      to={to ?? today}
    />
  );
}

function Skeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-4">
      <div className="h-10 rounded-lg bg-raised" />
      <div className="h-12 rounded-2xl bg-raised" />
      <div className="h-72 rounded-2xl bg-raised" />
      <div className="h-72 rounded-2xl bg-raised" />
    </div>
  );
}

export default function HistoryPage({ searchParams }: { searchParams: Query }) {
  return (
    <>
      <PageHeader title="History" description="Everything Maestro has recommended, and whether it was done in Meta." />
      <Suspense fallback={<Skeleton />}>
        <History searchParams={searchParams} />
      </Suspense>
    </>
  );
}
