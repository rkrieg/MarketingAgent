"use client";

import { useState, useTransition } from "react";
import { readChangesNow, saveLearnFrom } from "@/app/actions/feedback";
import { Callout, ghostButton, primaryButton } from "../ui";

export type Person = { name: string; changes: number };

// Who Maestro learns from in Meta. Admins tick people; members see the list.
export function LearnFrom({ people, picked, canEdit }: { people: Person[]; picked: string[]; canEdit: boolean }) {
  const [chosen, setChosen] = useState(() => new Set(picked));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: "critical" | "good"; text: string } | null>(null);
  const changed = chosen.size !== picked.length || picked.some((name) => !chosen.has(name));

  const toggle = (name: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const save = () =>
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await saveLearnFrom([...chosen]);
        setMessage(
          result.ok
            ? { tone: "good", text: chosen.size ? "Saved. Maestro is reading their changes now. New lessons show up here in a few minutes." : "Saved." }
            : { tone: "critical", text: result.message },
        );
      } catch {
        setMessage({ tone: "critical", text: "Couldn't save. Check your connection and try again." });
      }
    });

  const readNow = () =>
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await readChangesNow();
        setMessage(
          result.ok
            ? { tone: "good", text: result.added ? `Read ${result.added} new ${result.added === 1 ? "change" : "changes"} from Meta.` : "Up to date. No new changes in Meta." }
            : { tone: "critical", text: result.message },
        );
      } catch {
        setMessage({ tone: "critical", text: "Couldn't read Meta. Check your connection and try again." });
      }
    });

  const readButton = canEdit ? (
    <button type="button" onClick={readNow} disabled={pending} className={ghostButton}>
      {pending ? "Reading Meta…" : "Read changes from Meta now"}
    </button>
  ) : null;

  if (people.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">No changes read yet. The next morning brief reads the last 90 days from Meta.</p>
        {readButton ? <span>{readButton}</span> : null}
        {message ? <Callout tone={message.tone} title={message.text} /> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {people.map((person) => (
          <li key={person.name}>
            <label className={`flex items-center gap-3 text-sm ${canEdit ? "cursor-pointer" : ""}`}>
              <input
                type="checkbox"
                checked={chosen.has(person.name)}
                disabled={!canEdit || pending}
                onChange={() => toggle(person.name)}
                className="size-4 accent-accent"
              />
              <span className="font-medium text-fg">{person.name}</span>
              <span className="text-xs text-subtle">
                {person.changes} {person.changes === 1 ? "change" : "changes"}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {canEdit ? (
        <span className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={save} disabled={pending || !changed} className={`${primaryButton} h-8 px-3 text-[13px] disabled:opacity-60`}>
            Save
          </button>
          {readButton}
        </span>
      ) : null}
      {message ? <Callout tone={message.tone} title={message.text} /> : null}
    </div>
  );
}
