import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { addDays, dayIn } from "@/lib/brief/dates";
import { ruleClientId } from "@/lib/brief/rule-store";
import { callLine, feedbackByIds, feedbackSince, voterLabel as who, type FeedbackRow } from "@/lib/learning/feedback";
import { recentRuleIdeas } from "@/lib/learning/learn";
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

const rating = (row: FeedbackRow) => (row.verdict === "up" ? "👍" : row.verdict === "down" ? "👎" : "💬");

async function LessonsBody() {
  const user = await currentUser();
  if (!user) return null;

  const clientId = await ruleClientId();
  if (!clientId) {
    return <Callout tone="info" title="Lessons start after the first daily brief." />;
  }

  const [active, removed, recent, ideas] = await Promise.all([
    activeLessons(clientId),
    removedLessons(clientId),
    feedbackSince(clientId, addDays(dayIn(TIMEZONE), -30)),
    recentRuleIdeas(clientId),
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
        return [{ who: who(row), text: `${rating(row)} ${call} (${longDay(row.day)})${row.note ? ` — “${row.note}”` : ""}` }];
      }),
    };
  });

  const downs = recent.filter((r) => r.verdict === "down").length;
  const ups = recent.filter((r) => r.verdict === "up").length;
  const notes = recent.length - ups - downs;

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

      {ideas.length > 0 ? (
        <Card
          title="Feedback Maestro can't follow under the current rules"
          description="From the last two weeks. The rules win until an admin changes them on the Rules page."
        >
          <ul className="flex flex-col gap-2">
            {ideas.map((idea) => (
              <li key={idea} className="text-sm text-body [overflow-wrap:anywhere]">
                {idea}
              </li>
            ))}
          </ul>
          <Link href="/app/rules" className="mt-3 inline-block text-[13px] font-medium text-fg underline underline-offset-2">
            Open the Rules page
          </Link>
        </Card>
      ) : null}

      <Card
        title="Feedback, last 30 days"
        description={
          recent.length === 0
            ? "No feedback yet. Tap 👍 or 👎 under any call on the brief or in Slack, or tell Maestro in Claude."
            : `${ups} 👍, ${downs} 👎${notes ? `, ${notes} 💬 general ${notes === 1 ? "note" : "notes"}` : ""}. Maestro learns from new feedback about a minute after it comes in.`
        }
        flush={recent.length > 0}
      >
        {recent.length > 0 ? (
          <ul className="divide-y divide-line">
            {recent.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 px-5 py-3">
                <span className="flex flex-wrap items-center gap-2 text-sm text-fg">
                  <span aria-hidden>{rating(row)}</span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{callLine(row.targetName, row.action, row.budgetFrom, row.budgetTo)}</span>
                </span>
                {row.note ? <span className="text-[13px] leading-snug text-body [overflow-wrap:anywhere]">“{row.note}”</span> : null}
                <span className="text-xs text-subtle">
                  {who(row)} ·{" "}
                  {row.targetId ? (
                    <Link href={`/app?date=${row.day}`} className="underline underline-offset-2 hover:text-fg">
                      {longDay(row.day)} brief
                    </Link>
                  ) : (
                    longDay(row.day)
                  )}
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
        description="What Maestro learned from your feedback: 👍 and 👎 in the app and Slack, and what you tell it in Claude. The Rules page sets the numbers. Lessons cover the rest."
      />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-raised" />}>
        <LessonsBody />
      </Suspense>
    </div>
  );
}
