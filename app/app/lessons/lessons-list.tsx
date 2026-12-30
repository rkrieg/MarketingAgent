"use client";

import { useState, useTransition } from "react";
import { createLesson, deleteLesson, updateLesson, type ActionResult } from "@/app/actions/feedback";
import { Badge, Callout, ghostButton, inputClass, primaryButton } from "../ui";

export type LessonItem = {
  id: string;
  text: string;
  byMaestro: boolean;
  meta: string;
  from: { who: string; text: string }[];
  fromLabel: string;
};

const MAX = 500;

export function LessonsList({ lessons, canEdit }: { lessons: LessonItem[]; canEdit: boolean }) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState("");
  const [message, setMessage] = useState<string | null>(null);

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
        <p className="px-5 py-5 text-sm text-muted">
          No lessons yet. Maestro writes them here from the Meta changes of the people ticked below, and when people tap 👎 on a call and say why, or tell Maestro in Claude.
          {canEdit ? " You can also add one yourself below." : ""}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {lessons.map((lesson) => (
            <li key={lesson.id} className="flex flex-col gap-2 px-5 py-4">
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
                    className={`${inputClass} h-auto min-h-16 py-2 leading-snug`}
                  />
                  <span className="flex items-center gap-2">
                    <button type="submit" disabled={pending} className={`${primaryButton} h-8 px-3 text-[13px] disabled:opacity-60`}>
                      Save
                    </button>
                    <button type="button" onClick={() => setEditing(null)} className={ghostButton}>
                      Cancel
                    </button>
                  </span>
                </form>
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <p className="min-w-0 flex-1 text-sm leading-relaxed text-fg [overflow-wrap:anywhere]">{lesson.text}</p>
                  {canEdit ? (
                    <span className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          setDraft(lesson.text);
                          setEditing(lesson.id);
                        }}
                        className={ghostButton}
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
                        className={`${ghostButton} hover:text-critical`}
                      >
                        Remove
                      </button>
                    </span>
                  ) : null}
                </div>
              )}
              <span className="flex flex-wrap items-center gap-2 text-xs text-subtle">
                <Badge tone={lesson.byMaestro ? "accent" : "neutral"}>{lesson.byMaestro ? "Learned by Maestro" : "Added by a person"}</Badge>
                <span className="[overflow-wrap:anywhere]">{lesson.meta}</span>
              </span>
              {lesson.from.length > 0 ? (
                <details className="group text-[13px]">
                  <summary className="cursor-pointer select-none text-muted hover:text-fg">
                    {lesson.fromLabel}
                  </summary>
                  <ul className="mt-2 flex flex-col gap-1.5 border-l border-line pl-3">
                    {lesson.from.map((f, i) => (
                      <li key={i} className="leading-snug text-muted [overflow-wrap:anywhere]">
                        <span className="font-medium text-body">{f.who}</span>: {f.text}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canEdit ? (
        <form
          className="flex flex-col gap-2 border-t border-line px-5 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => createLesson(adding), () => setAdding(""));
          }}
        >
          <label htmlFor="new-lesson" className="text-[13px] font-medium text-body">
            Add a lesson
          </label>
          <textarea
            id="new-lesson"
            value={adding}
            maxLength={MAX}
            rows={2}
            onChange={(event) => setAdding(event.target.value)}
            placeholder="e.g. Don't trim Buy Before You Sell on 7-day numbers. It lags about a week."
            className={`${inputClass} h-auto min-h-16 py-2 leading-snug`}
          />
          <span>
            <button type="submit" disabled={pending || !adding.trim()} className={`${primaryButton} h-8 px-3 text-[13px] disabled:opacity-60`}>
              Add lesson
            </button>
          </span>
        </form>
      ) : null}

      {message ? (
        <div className="px-5 pb-4">
          <Callout tone="critical" title={message} />
        </div>
      ) : null}
    </div>
  );
}
