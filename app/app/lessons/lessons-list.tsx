"use client";

import { useMemo, useState, useTransition } from "react";
import { createLesson, deleteLesson, updateLesson, type ActionResult } from "@/app/actions/feedback";
import { Badge, Callout, ghostButton, inputClass, smallPrimaryButton } from "../ui";

// Where a lesson came from. Drives the filter and the small label on each row.
export type LessonKind = "meta" | "you" | "feedback" | "admin";

export type LessonItem = {
  id: string;
  text: string;
  kind: LessonKind;
  meta: string;
  from: { who: string; text: string }[];
  fromLabel: string;
};

const MAX = 500;
// Rows shown before "Show all". The rest stay one click away.
const FIRST = 8;

const kinds: { key: LessonKind; label: string; tone: "accent" | "info" | "good" | "neutral" }[] = [
  { key: "meta", label: "From Meta", tone: "accent" },
  { key: "you", label: "Told by you", tone: "info" },
  { key: "feedback", label: "From 👍 / 👎", tone: "good" },
  { key: "admin", label: "Added by hand", tone: "neutral" },
];
const kindInfo = Object.fromEntries(kinds.map((k) => [k.key, k])) as Record<LessonKind, (typeof kinds)[number]>;

const chip = (active: boolean) =>
  `inline-flex h-8 items-center gap-2 rounded-full border px-4 text-xs font-medium transition ${
    active ? "border-primary bg-primary text-on-primary" : "border-line-strong text-muted hover:text-fg"
  }`;

export function LessonsList({ lessons, canEdit }: { lessons: LessonItem[]; canEdit: boolean }) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<LessonKind | "all">("all");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);

  const counts = useMemo(() => {
    const out: Record<LessonKind, number> = { meta: 0, you: 0, feedback: 0, admin: 0 };
    for (const lesson of lessons) out[lesson.kind] += 1;
    return out;
  }, [lessons]);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return lessons.filter((l) => (filter === "all" || l.kind === filter) && (!words || l.text.toLowerCase().includes(words)));
  }, [lessons, filter, query]);
  const visible = showAll || query ? shown : shown.slice(0, FIRST);

  const run = (action: () => Promise<ActionResult>, done?: () => void) =>
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await action();
        if (result.ok) done?.();
        else setMessage(result.message);
      } catch {
        setMessage("Couldn't save. Check your connection and try again.");
      }
    });

  return (
    <div className="flex flex-col">
      {lessons.length === 0 ? (
        <p className="px-4 sm:px-6 py-6 text-sm text-muted">
          No lessons yet. Maestro writes them from the Meta changes of the people ticked under “Learn from changes in Meta”, from what you tell it, and from 👎 with a note.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 sm:px-6 py-4">
            <button type="button" className={chip(filter === "all")} onClick={() => setFilter("all")}>
              All <span className="opacity-60">{lessons.length}</span>
            </button>
            {kinds
              .filter((k) => counts[k.key] > 0)
              .map((k) => (
                <button key={k.key} type="button" className={chip(filter === k.key)} onClick={() => setFilter(k.key)}>
                  {k.label} <span className="opacity-60">{counts[k.key]}</span>
                </button>
              ))}
            {lessons.length > 6 ? (
              <input
                type="search"
                aria-label="Search lessons"
                placeholder="Search lessons"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className={`${inputClass} ml-auto w-full sm:w-48`}
              />
            ) : null}
          </div>

          {visible.length === 0 ? <p className="px-4 sm:px-6 py-6 text-sm text-muted">No lessons match.</p> : null}

          <ul className="divide-y divide-line">
            {visible.map((lesson) => (
              <li key={lesson.id} className="group flex flex-col gap-2 px-4 sm:px-6 py-4">
                {editing === lesson.id ? (
                  <form
                    className="flex flex-col gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      run(() => updateLesson(lesson.id, draft), () => setEditing(null));
                    }}
                  >
                    <textarea
                      aria-label="Lesson"
                      value={draft}
                      maxLength={MAX}
                      rows={2}
                      autoFocus
                      onChange={(event) => setDraft(event.target.value)}
                      className={`${inputClass} h-auto min-h-16 py-2`}
                    />
                    <span className="flex items-center gap-2">
                      <button type="submit" disabled={pending} className={`${smallPrimaryButton} disabled:opacity-60`}>
                        Save
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className={ghostButton}>
                        Cancel
                      </button>
                    </span>
                  </form>
                ) : (
                  <p className="text-sm text-fg [overflow-wrap:anywhere]">{lesson.text}</p>
                )}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-subtle">
                  <Badge tone={kindInfo[lesson.kind].tone}>{kindInfo[lesson.kind].label}</Badge>
                  <span className="[overflow-wrap:anywhere]">{lesson.meta}</span>
                  {canEdit && editing !== lesson.id ? (
                    <span className="ml-auto flex items-center gap-4 transition sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          setDraft(lesson.text);
                          setEditing(lesson.id);
                        }}
                        className="hover:text-fg"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          if (window.confirm("Remove this lesson? Maestro stops following it and won't learn it again.")) {
                            run(() => deleteLesson(lesson.id));
                          }
                        }}
                        className="hover:text-critical"
                      >
                        Remove
                      </button>
                    </span>
                  ) : null}
                </div>

                {lesson.from.length > 0 ? (
                  <details className="text-xs">
                    <summary className="cursor-pointer select-none text-muted hover:text-fg">{lesson.fromLabel}</summary>
                    <ul className="mt-2 flex max-h-56 flex-col gap-2 overflow-y-auto border-l border-line pl-4">
                      {lesson.from.map((f, i) => (
                        <li key={i} className="text-muted [overflow-wrap:anywhere]">
                          <span className="font-medium text-body">{f.who}</span>: {f.text}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>

          {!query && shown.length > FIRST ? (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="border-t border-line px-4 sm:px-6 py-2 text-left text-sm font-medium text-muted hover:text-fg">
              {showAll ? "Show fewer" : `Show all ${shown.length} lessons`}
            </button>
          ) : null}
        </>
      )}

      {canEdit ? (
        adding === null ? (
          <button type="button" onClick={() => setAdding("")} className="border-t border-line px-4 sm:px-6 py-2 text-left text-sm font-medium text-muted hover:text-fg">
            + Add a lesson by hand
          </button>
        ) : (
          <form
            className="flex flex-col gap-2 border-t border-line px-4 sm:px-6 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => createLesson(adding), () => setAdding(null));
            }}
          >
            <textarea
              aria-label="New lesson"
              value={adding}
              maxLength={MAX}
              rows={2}
              autoFocus
              onChange={(event) => setAdding(event.target.value)}
              placeholder="e.g. Don't trim Buy Before You Sell on 7-day numbers. It lags about a week."
              className={`${inputClass} h-auto min-h-16 py-2`}
            />
            <span className="flex items-center gap-2">
              <button type="submit" disabled={pending || !adding.trim()} className={`${smallPrimaryButton} disabled:opacity-60`}>
                Add lesson
              </button>
              <button type="button" onClick={() => setAdding(null)} className={ghostButton}>
                Cancel
              </button>
            </span>
          </form>
        )
      ) : null}

      {message ? (
        <div className="px-4 sm:px-6 pb-4">
          <Callout tone="critical" title={message} />
        </div>
      ) : null}
    </div>
  );
}
