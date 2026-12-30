"use client";

import { useState, useTransition } from "react";
import { settleClashAction, tellMaestroAboutBrief, tellMaestroAction } from "@/app/actions/feedback";
import { MicButton, useSpeech } from "../speech";
import { Badge, Callout, ghostButton, inputClass, primaryButton } from "../ui";

const MAX = 20_000;

const DEFAULT_PLACEHOLDER =
  "e.g. Never trim more than 15% at once. Give new video ad sets 5 days before turning them off. Don't touch BBYS budgets on 7-day numbers, it lags about a week.";

// With a briefId, the words are read against that brief's calls: a reaction to a call is saved as 👍 / 👎 with a note.
// compact: one short box with the buttons beside it, for the top of the brief's budget changes.
export function TellMaestro({
  briefId,
  placeholder = DEFAULT_PLACEHOLDER,
  rows = 5,
  compact = false,
}: {
  briefId?: string;
  placeholder?: string;
  rows?: number;
  compact?: boolean;
}) {
  const [words, setWords] = useState("");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: "critical" | "good"; text: string } | null>(null);
  const speech = useSpeech(setWords);

  const send = () => {
    speech.stop();
    startTransition(async () => {
      setMessage(null);
      try {
        const result = briefId ? await tellMaestroAboutBrief(briefId, words) : await tellMaestroAction(words);
        if (result.ok) {
          setWords("");
          setMessage({ tone: "good", text: result.reply || "Got it. Saved." });
        } else setMessage({ tone: "critical", text: result.message });
      } catch {
        setMessage({ tone: "critical", text: "Couldn't send. Check your connection and try again." });
      }
    });
  };

  const sendButton = (
    <button type="submit" disabled={pending || !words.trim()} className={`${primaryButton} h-8 px-3 text-[13px] disabled:opacity-60`}>
      {pending ? "Maestro is reading…" : "Send to Maestro"}
    </button>
  );
  const box = (
    <textarea
      aria-label={briefId ? "Your take on today's calls" : "Your guidelines"}
      value={words}
      maxLength={MAX}
      rows={compact && !words ? 1 : rows}
      disabled={pending}
      onChange={(event) => setWords(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && words.trim()) event.currentTarget.form?.requestSubmit();
      }}
      placeholder={placeholder}
      className={`${inputClass} h-auto py-2 leading-snug ${compact ? "min-h-9 flex-1 resize-y" : "min-h-28"}`}
    />
  );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {compact ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          {box}
          <span className="flex shrink-0 items-center gap-2">
            <MicButton speech={speech} disabled={pending} />
            {sendButton}
          </span>
        </div>
      ) : (
        <>
          {box}
          <span className="flex flex-wrap items-center gap-2">
            {sendButton}
            <MicButton speech={speech} disabled={pending} />
            <span className="text-xs text-subtle">Paste notes, type, or say it. Maestro keeps your exact words.</span>
          </span>
        </>
      )}
      {message ? <Callout tone={message.tone} title={message.text} /> : null}
    </form>
  );
}

export type ClashItem = { text: string; proposed: string; resolved: "new" | "old" | null };

export type GuidanceItem = {
  id: string;
  words: string;
  meta: string;
  reply: string | null;
  added: number;
  rated: number;
  updated: number;
  clashes: ClashItem[];
  failed: boolean;
};

export function GuidanceList({ items, canEdit }: { items: GuidanceItem[]; canEdit: boolean }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const settle = (id: string, index: number, choice: "new" | "old") =>
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await settleClashAction(id, index, choice);
        if (!result.ok) setMessage(result.message);
      } catch {
        setMessage("Couldn't save. Check your connection and try again.");
      }
    });

  return (
    <div className="flex flex-col">
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.id} className="flex flex-col gap-2 px-5 py-4">
            <details className="group">
              <summary className="cursor-pointer select-none text-sm text-fg [overflow-wrap:anywhere]">
                “{item.words.length > 160 ? `${item.words.slice(0, 160)}…` : item.words}”
              </summary>
              {item.words.length > 160 ? (
                <p className="mt-2 whitespace-pre-wrap border-l border-line pl-3 text-[13px] leading-snug text-body [overflow-wrap:anywhere]">{item.words}</p>
              ) : null}
            </details>
            <span className="flex flex-wrap items-center gap-2 text-xs text-subtle">
              {item.failed ? <Badge tone="critical">Not read yet</Badge> : null}
              {item.rated ? <Badge tone="accent">{item.rated} {item.rated === 1 ? "call" : "calls"} rated</Badge> : null}
              {item.added ? <Badge tone="accent">{item.added} new {item.added === 1 ? "lesson" : "lessons"}</Badge> : null}
              {item.updated ? <Badge tone="accent">{item.updated} updated</Badge> : null}
              <span>{item.meta}</span>
            </span>
            {item.reply ? <p className="text-[13px] leading-snug text-muted [overflow-wrap:anywhere]">{item.reply}</p> : null}
            {item.clashes.map((clash, index) => (
              <div key={index} className="flex flex-col gap-2 rounded-lg border border-line bg-raised px-3 py-2.5">
                <p className="text-[13px] leading-snug text-fg [overflow-wrap:anywhere]">
                  <span className="font-medium">This clashes with what you said before. </span>
                  {clash.text}
                </p>
                {clash.resolved ? (
                  <span className="text-xs text-subtle">{clash.resolved === "new" ? "You went with the new one." : "You kept what you had."}</span>
                ) : canEdit ? (
                  <span className="flex flex-wrap gap-2">
                    <button type="button" disabled={pending} onClick={() => settle(item.id, index, "new")} className={`${primaryButton} h-7 px-2.5 text-xs disabled:opacity-60`}>
                      Use the new one
                    </button>
                    <button type="button" disabled={pending} onClick={() => settle(item.id, index, "old")} className={ghostButton}>
                      Keep what I had
                    </button>
                  </span>
                ) : (
                  <span className="text-xs text-subtle">Waiting for an admin to pick.</span>
                )}
                {!clash.resolved ? <span className="text-xs text-subtle [overflow-wrap:anywhere]">New one would be: {clash.proposed}</span> : null}
              </div>
            ))}
          </li>
        ))}
      </ul>
      {message ? (
        <div className="px-5 pb-4">
          <Callout tone="critical" title={message} />
        </div>
      ) : null}
    </div>
  );
}
