import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { addDays, dayIn } from "@/lib/brief/dates";
import { ruleClientId } from "@/lib/brief/rule-store";
import { callLine, feedbackByIds, feedbackSince, voterLabel as who, type FeedbackRow } from "@/lib/learning/feedback";
import { changeActors, changeLine, changesByIds, HISTORY_DAYS, learnFromList } from "@/lib/learning/changes";
import { listGuidance, type GuidanceResult } from "@/lib/learning/guidance";
import { learningStatus, recentRuleIdeas } from "@/lib/learning/learn";
import { activeLessons, removedLessons } from "@/lib/learning/lessons";
import { canEditRules } from "@/lib/users";
import { currentUser } from "../current-user";
import { longDay } from "../format";
import { Badge, Callout, Card, PageHeader, smallPrimaryButton, StatusIcon } from "../ui";
import { Widget } from "../widget";
import { LearnFrom } from "./learn-from";
import { LearningStatus } from "./learning-status";
import { LessonsList, type LessonItem } from "./lessons-list";
import { GuidanceList, TellMaestro, type GuidanceItem } from "./tell-maestro";

export const metadata: Metadata = { title: "Lessons · Maestro" };

const TIMEZONE = "America/Los_Angeles";

function when(date: Date) {
  return date.toLocaleDateString("en-US", { timeZone: TIMEZONE, month: "short", day: "numeric", year: "numeric" });
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function fromLabel(ratings: number, changes: number, told: boolean) {
  const parts = [
    ratings ? plural(ratings, "rating", "ratings") : null,
    changes ? plural(changes, "change in Meta", "changes in Meta") : null,
    told ? "what you told Maestro" : null,
  ];
  return `Learned from ${parts.filter(Boolean).join(" and ")}`;
}

const rating = (row: FeedbackRow) => (row.verdict === "up" ? "👍" : row.verdict === "down" ? "👎" : "💬");

async function LessonsBody() {
  const user = await currentUser();
  if (!user) return null;

  const clientId = await ruleClientId();
  if (!clientId) {
    return <Callout tone="info" title="Lessons start after the first daily brief." />;
  }

  const today = dayIn(TIMEZONE);
  const [active, removed, recent, ideas, people, learnFrom, told, status] = await Promise.all([
    activeLessons(clientId),
    removedLessons(clientId),
    feedbackSince(clientId, addDays(today, -30)),
    recentRuleIdeas(clientId),
    changeActors(clientId, addDays(today, -HISTORY_DAYS)),
    learnFromList(clientId),
    listGuidance(clientId, 20),
    learningStatus(clientId),
  ]);
  const toldById = new Map(told.map((row) => [row.id, row]));
  const [sources, changes] = await Promise.all([
    feedbackByIds([...new Set(active.flatMap((l) => l.feedbackIds))]),
    changesByIds([...new Set(active.flatMap((l) => l.changeIds))]),
  ]);
  const byId = new Map(sources.map((row) => [row.id, row]));
  const changeById = new Map(changes.map((row) => [row.id, row]));
  const canEdit = canEditRules(user.role);

  const items: LessonItem[] = active.map((lesson) => {
    const byMaestro = lesson.source === "maestro";
    const kind: LessonItem["kind"] = lesson.changeIds.length
      ? "meta"
      : lesson.guidanceIds.length
        ? "you"
        : byMaestro
          ? "feedback"
          : "admin";
    const edited = lesson.updatedBy ? ` · Edited by ${lesson.updatedBy}, ${when(lesson.updatedAt)}` : "";
    return {
      id: lesson.id,
      text: lesson.text,
      kind,
      meta: `${byMaestro ? "" : `${lesson.createdBy} · `}${when(lesson.createdAt)}${edited}`,
      from: [
        ...lesson.feedbackIds.flatMap((id) => {
          const row = byId.get(id);
          if (!row) return [];
          const call = callLine(row.targetName, row.action, row.budgetFrom, row.budgetTo);
          return [{ who: who(row), text: `${rating(row)} ${call} (${longDay(row.day)})${row.note ? ` — “${row.note}”` : ""}` }];
        }),
        ...lesson.changeIds.flatMap((id) => {
          const row = changeById.get(id);
          return row ? [{ who: row.actor, text: `${changeLine(row)} in Meta (${longDay(row.day)})` }] : [];
        }),
        ...lesson.guidanceIds.flatMap((id) => {
          const row = toldById.get(id);
          return row ? [{ who: row.by, text: `“${row.words.length > 300 ? `${row.words.slice(0, 300)}…` : row.words}” (${when(row.createdAt)})` }] : [];
        }),
      ],
      fromLabel: fromLabel(
        lesson.feedbackIds.filter((id) => byId.has(id)).length,
        lesson.changeIds.filter((id) => changeById.has(id)).length,
        lesson.guidanceIds.length > 0,
      ),
    };
  });

  const toldItems: GuidanceItem[] = told.map((row) => {
    const result = row.result as GuidanceResult | null;
    return {
      id: row.id,
      words: row.words,
      meta: `${row.by}${row.source === "claude" ? " in Claude" : row.source === "extension" ? " in Ads Manager" : ""} · ${when(row.createdAt)}`,
      reply: result?.reply ?? null,
      added: result?.added.length ?? 0,
      rated: result?.calls?.length ?? 0,
      updated: result?.updated.length ?? 0,
      clashes: (result?.clashes ?? []).map((c) => ({ text: c.text, proposed: c.proposed, resolved: c.resolved })),
      failed: !result,
    };
  });

  const learningWhat =
    status.running === null
      ? null
      : status.running.trigger === "feedback"
        ? "from new feedback"
        : learnFrom.names.length
          ? `from ${learnFrom.names.join(" and ")}'s changes in Meta`
          : "from new feedback and changes";
  const lastLine = status.last?.finishedAt
    ? status.last.error
      ? `Last learning run failed (${when(status.last.finishedAt)}): ${status.last.error}`
      : `Last learned ${when(status.last.finishedAt)}: ${status.last.learned.length ? plural(status.last.learned.length, "new lesson", "new lessons") : "nothing new"}.`
    : null;

  const downs = recent.filter((r) => r.verdict === "down").length;
  const ups = recent.filter((r) => r.verdict === "up").length;
  const notes = recent.length - ups - downs;

  return (
    <>
      {canEdit ? null : <Callout tone="info" title="You can read the lessons. Admins can change them." />}

      <LearningStatus running={learningWhat} startedMinutesAgo={status.running?.minutesAgo ?? 0} last={lastLine} />

      {ideas.length > 0 ? (
        <section className="flex flex-col gap-4 rounded-2xl border border-warning-line p-4 text-warning [--tint:var(--warning-bg)] glass-tint sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 gap-4">
              <StatusIcon kind="alert" className="mt-1 text-warning" />
              <div className="flex min-w-0 flex-col gap-1">
                <h2 className="text-sm font-semibold text-warning">
                  {ideas.length === 1 ? "1 thing" : `${ideas.length} things`} Maestro can&apos;t copy until a rule changes
                </h2>
                <p className="text-sm text-body">
                  Seen in the changes and feedback of the last two weeks. The rules win until an admin changes them.
                </p>
              </div>
            </div>
            {canEdit ? (
              <Link href="/app/rules" className={`${smallPrimaryButton} shrink-0`}>
                Open Rules
              </Link>
            ) : null}
          </div>
          <ul className="flex flex-col gap-2 pl-8">
            {ideas.map((idea) => (
              <li key={idea} className="list-disc text-sm text-fg marker:text-warning [overflow-wrap:anywhere]">
                {idea}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <Card
            title={`Lessons in use (${items.length})`}
            description="The daily brief follows these. The Rules page still wins: limits like the raise cap and the waiting days always apply."
            flush
          >
            <LessonsList lessons={items} canEdit={canEdit} />
          </Card>

        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {canEdit ? (
            <Card
              title="Tell Maestro"
              description="Type, paste, or say how you want budgets handled, in your own words. Maestro turns it into lessons, and tells you if it clashes with something you said before."
            >
              <TellMaestro />
            </Card>
          ) : null}

          <Card
            title="Learn from changes in Meta"
            description={`Maestro reads who changed budgets or turned ad sets on or off in Meta over the last ${HISTORY_DAYS} days, and every morning after. It learns only from the people ticked here and ignores everyone else's changes.`}
          >
            <LearnFrom
              people={people.map((p) => ({ name: p.actor, changes: p.changes }))}
              picked={learnFrom.names}
              canEdit={canEdit}
            />
          </Card>

          {toldItems.length > 0 ? (
            <Widget
              title="What you told Maestro"
              description="Kept word for word. Maestro checks new guidance against these."
              facts={toldItems.some((t) => t.clashes.some((c) => !c.resolved)) ? <Badge tone="warning">Needs a pick</Badge> : <Badge>{toldItems.length}</Badge>}
            >
              <GuidanceList items={toldItems} canEdit={canEdit} />
            </Widget>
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
                  <li key={row.id} className="flex flex-col gap-1 px-4 sm:px-6 py-4">
                    <span className="flex flex-wrap items-center gap-2 text-sm text-fg">
                      <span aria-hidden>{rating(row)}</span>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{callLine(row.targetName, row.action, row.budgetFrom, row.budgetTo)}</span>
                    </span>
                    {row.note ? <span className="text-sm text-body [overflow-wrap:anywhere]">“{row.note}”</span> : null}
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
                  <li key={lesson.id} className="flex flex-col gap-1 px-4 sm:px-6 py-4">
                    <span className="text-sm text-muted line-through decoration-faint [overflow-wrap:anywhere]">{lesson.text}</span>
                    <span className="text-xs text-subtle">
                      Removed by {lesson.removedBy} · {lesson.removedAt ? when(lesson.removedAt) : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </Widget>
          ) : null}
        </div>
      </div>
    </>
  );
}

export default function LessonsPage() {
  return (
    <div className="flex max-w-7xl flex-col gap-6">
      <PageHeader
        title="Lessons"
        description="What Maestro learned from what you tell it here, from the budget changes your best people make in Meta, from 👍 and 👎 in the app and Slack, and from what you tell it in Claude. The Rules page sets the numbers. Lessons cover the rest."
      />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-raised" />}>
        <LessonsBody />
      </Suspense>
    </div>
  );
}
