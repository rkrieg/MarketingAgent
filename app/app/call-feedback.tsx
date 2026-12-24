"use client";

import { useOptimistic, useState, useTransition } from "react";
import { rateCall } from "@/app/actions/feedback";
import { ghostButton, inputClass, primaryButton } from "./ui";

export type Vote = { verdict: "up" | "down"; note: string | null };
export type OtherVote = Vote & { name: string; source: string };

// 👍 / 👎 under one call. 👎 asks what's wrong. Maestro reads both the next morning.
export function CallFeedback({
  briefId,
  targetId,
  mine,
  others,
}: {
  briefId: string;
  targetId: string;
  mine: Vote | null;
  others: OtherVote[];
}) {
  const [vote, setVote] = useOptimistic(mine);
  const [pending, startTransition] = useTransition();
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState(mine?.note ?? "");
  const [message, setMessage] = useState<string | null>(null);

  const send = (verdict: "up" | "down" | null, note?: string | null, after?: () => void) =>
    startTransition(async () => {
      setVote(verdict ? { verdict, note: note ?? (verdict === vote?.verdict ? (vote?.note ?? null) : null) } : null);
      setMessage(null);
      try {
        const result = await rateCall(briefId, targetId, verdict, note);
        if (!result.ok) setMessage(result.message);
        else after?.();
      } catch {
        setMessage("Couldn't save. Check your connection and try again.");
      }
    });

  const click = (verdict: "up" | "down") => {
    if (vote?.verdict === verdict) {
      setWriting(false);
      send(null);
      return;
    }
    if (verdict === "down") {
      setDraft("");
      setWriting(true);
    } else setWriting(false);
    send(verdict);
  };

  const ups = others.filter((o) => o.verdict === "up").length + (vote?.verdict === "up" ? 1 : 0);
  const downs = others.filter((o) => o.verdict === "down").length + (vote?.verdict === "down" ? 1 : 0);
  const notes = [
    ...(vote?.verdict === "down" && vote.note && !writing ? [{ name: "You", source: "app", note: vote.note, mine: true }] : []),
    ...others.flatMap((o) => (o.verdict === "down" && o.note ? [{ name: o.name, source: o.source, note: o.note, mine: false }] : [])),
  ];

  const button = (verdict: "up" | "down", label: string, count: number) => {
    const on = vote?.verdict === verdict;
    const tone = verdict === "up" ? "border-good-line bg-good-bg text-good" : "border-critical-line bg-critical-bg text-critical";
    return (
      <button
        type="button"
        aria-pressed={on}
        disabled={pending}
        onClick={() => click(verdict)}
        title={on ? "Tap again to take it back" : undefined}
        className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[12px] font-medium transition disabled:opacity-60 ${
          on ? tone : "border-line text-muted hover:bg-raised hover:text-fg"
        }`}
      >
        <span aria-hidden>{verdict === "up" ? "👍" : "👎"}</span>
        {label}
        {count > 0 ? <span className="tabular-nums text-subtle">{count}</span> : null}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {button("up", "Good call", ups)}
        {button("down", "Not right", downs)}
        {vote?.verdict === "down" && !writing ? (
          <button type="button" onClick={() => { setDraft(vote.note ?? ""); setWriting(true); }} className={ghostButton}>
            {vote.note ? "Edit note" : "Add a note"}
          </button>
        ) : null}
      </div>

      {writing ? (
        <form
          className="flex max-w-xl flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            send("down", draft, () => setWriting(false));
          }}
        >
          <label className="text-[12px] font-medium text-body" htmlFor={`note-${targetId}`}>
            What&apos;s wrong? Maestro reads this tomorrow morning.
          </label>
          <textarea
            id={`note-${targetId}`}
            value={draft}
            maxLength={2000}
            rows={2}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            placeholder="e.g. BBYS always lags a week, don't trim it on 7-day numbers"
            className={`${inputClass} h-auto min-h-16 py-2 leading-snug`}
          />
          <span className="flex items-center gap-2">
            <button type="submit" disabled={pending} className={`${primaryButton} h-8 px-3 text-[13px] disabled:opacity-60`}>
              Save note
            </button>
            <button type="button" onClick={() => setWriting(false)} className={ghostButton}>
              {vote?.note ? "Cancel" : "Skip"}
            </button>
          </span>
        </form>
      ) : null}

      {notes.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {notes.map((n, i) => (
            <li key={i} className="text-[12px] leading-snug text-muted [overflow-wrap:anywhere]">
              <span className="font-medium text-body">{n.name}</span>
              {n.source === "slack" ? " in Slack" : n.source === "claude" ? " in Claude" : ""}: “{n.note}”
            </li>
          ))}
        </ul>
      ) : null}

      {message ? <p className="text-[12px] font-medium text-critical">{message}</p> : null}
    </div>
  );
}
