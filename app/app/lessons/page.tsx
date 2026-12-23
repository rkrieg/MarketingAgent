import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { addDays, dayIn } from "@/lib/brief/dates";
import { ruleClientId } from "@/lib/brief/rule-store";
import { callLine, feedbackByIds, feedbackSince, type FeedbackRow } from "@/lib/learning/feedback";
import { activeLessons, removedLessons } from "@/lib/learning/lessons";
import { canEditRules } from "@/lib/users";
import { currentUser } from "../current-user";
import { longDay } from "../format";
import { Badge, Callout, Card, PageHeader } from "../ui";
import { Widget } from "../widget";
import { LessonsList, type LessonItem } from "./lessons-list";

export const metadata: Metadata = { title: "Lessons · Maestro" };

const TIMEZONE = "America/Los_Angeles";

function when(date: Date) {
  return date.toLocaleDateString("en-US", { timeZone: TIMEZONE, month: "short", day: "numeric", year: "numeric" });
}

const who = (row: FeedbackRow) => (row.source === "app" ? row.voterName.split("@")[0] : `${row.voterName} in Slack`);

async function LessonsBody() {
  const user = await currentUser();
  if (!user) return null;

  const clientId = await ruleClientId();
  if (!clientId) {
    return <Callout tone="info" title="Lessons start after the first daily brief." />;
  }

  const [active, removed, recent] = await Promise.all([
    activeLessons(clientId),
    removedLessons(clientId),
    feedbackSince(clientId, addDays(dayIn(TIMEZONE), -30)),
  ]);
  const sources = await feedbackByIds([...new Set(active.flatMap((l) => l.feedbackIds))]);
  const byId = new Map(sources.map((row) => [row.id, row]));
  const canEdit = canEditRules(user.role);

  const items: LessonItem[] = active.map((lesson) => {
    const byMaestro = lesson.source === "maestro";
    const edited = lesson.updatedBy ? ` · Edited by ${lesson.updatedBy}, ${when(lesson.updatedAt)}` : "";
    return {
      id: lesson.id,
      text: lesson.text,
      byMaestro,
      meta: `${byMaestro ? "" : `${lesson.createdBy} · `}${when(lesson.createdAt)}${edited}`,
      from: lesson.feedbackIds.flatMap((id) => {
        const row = byId.get(id);
        if (!row) return [];
        const call = callLine(row.targetName, row.action, row.budgetFrom, row.budgetTo);
        const rating = row.verdict === "up" ? "👍" : "👎";
        return [{ who: who(row), text: `${rating} ${call} (${longDay(row.day)})${row.note ? ` — “${row.note}”` : ""}` }];
      }),
    };
  });

  const downs = recent.filter((r) => r.verdict === "down").length;

  return (
    <>
      {canEdit ? null : <Callout tone="info" title="You can read the lessons. Admins can change them." />}

      <Card
        title="Lessons in use"
        description="The daily brief follows these. They never get around the Rules page: limits like the raise cap and the waiting days still apply."
        flush
      >
        <LessonsList lessons={items} canEdit={canEdit} />
      </Card>

      <Card
        title="Feedback, last 30 days"
        description={
          recent.length === 0
            ? "No ratings yet. Tap 👍 or 👎 under any call on the brief, or in Slack."
            : `${recent.length - downs} 👍 and ${downs} 👎. Maestro reads new ones each morning before it writes the brief.`
        }
        flush={recent.length > 0}
      >
        {recent.length > 0 ? (
          <ul className="divide-y divide-line">
            {recent.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 px-5 py-3">
                <span className="flex flex-wrap items-center gap-2 text-sm text-fg">
                  <span aria-hidden>{row.verdict === "up" ? "👍" : "👎"}</span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{callLine(row.targetName, row.action, row.budgetFrom, row.budgetTo)}</span>
                </span>
                {row.note ? <span className="text-[13px] leading-snug text-body [overflow-wrap:anywhere]">“{row.note}”</span> : null}
                <span className="text-xs text-subtle">
                  {who(row)} ·{" "}
                  <Link href={`/app?date=${row.day}`} className="underline underline-offset-2 hover:text-fg">
                    {longDay(row.day)} brief
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      {removed.length > 0 ? (
        <Widget title="Removed lessons" description="Maestro won't learn these again." facts={<Badge>{removed.length}</Badge>}>
          <ul className="divide-y divide-line">
            {removed.map((lesson) => (
              <li key={lesson.id} className="flex flex-col gap-1 px-5 py-3">
                <span className="text-sm text-muted line-through decoration-faint [overflow-wrap:anywhere]">{lesson.text}</span>
                <span className="text-xs text-subtle">
                  Removed by {lesson.removedBy} · {lesson.removedAt ? when(lesson.removedAt) : ""}
                </span>
              </li>
            ))}
          </ul>
        </Widget>
      ) : null}
    </>
  );
}

export default function LessonsPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader
        title="Lessons"
        description="What Maestro learned from your 👍 and 👎. The Rules page sets the numbers. Lessons cover the rest."
      />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-raised" />}>
        <LessonsBody />
      </Suspense>
    </div>
  );
}
