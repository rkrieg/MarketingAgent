"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { settleClashAction, tellMaestroAboutBrief, tellMaestroAction } from "@/app/actions/feedback";
import { Badge, Callout, ghostButton, inputClass, primaryButton } from "../ui";

const MAX = 20_000;

// The browser's own speech-to-text, where it has one (Chrome, Edge, Safari).
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};
type RecognitionClass = new () => Recognition;

function speechClass(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noSubscribe = () => () => {};

const DEFAULT_PLACEHOLDER =
  "e.g. Never trim more than 15% at once. Give new video ad sets 5 days before turning them off. Don't touch BBYS budgets on 7-day numbers, it lags about a week.";

// With a briefId, the words are read against that brief's calls: a reaction to a call is saved as 👍 / 👎 with a note.
export function TellMaestro({ briefId, placeholder = DEFAULT_PLACEHOLDER, rows = 5 }: { briefId?: string; placeholder?: string; rows?: number }) {
  const [words, setWords] = useState("");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: "critical" | "good"; text: string } | null>(null);
  const [listening, setListening] = useState(false);
  // Known only in the browser. The server renders without the mic button.
  const canSpeak = useSyncExternalStore(noSubscribe, () => speechClass() !== null, () => false);
  const recognition = useRef<Recognition | null>(null);

  useEffect(() => () => recognition.current?.stop(), []);

  const toggleMic = () => {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Speech = speechClass();
    if (!Speech) return;
    const r = new Speech();
    r.continuous = true;
    r.interimResults = false;
    r.lang = "en-US";
    r.onresult = (event) => {
      let heard = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) heard += event.results[i][0].transcript;
      }
      if (heard.trim()) setWords((current) => `${current}${current && !current.endsWith(" ") ? " " : ""}${heard.trim()}`);
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recognition.current = r;
    r.start();
    setListening(true);
  };

  const send = () => {
    recognition.current?.stop();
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

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <textarea
        aria-label="Your guidelines"
        value={words}
        maxLength={MAX}
        rows={rows}
        disabled={pending}
        onChange={(event) => setWords(event.target.value)}
        placeholder={placeholder}
        className={`${inputClass} h-auto min-h-28 py-2 leading-snug`}
      />
      <span className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={pending || !words.trim()} className={`${primaryButton} h-8 px-3 text-[13px] disabled:opacity-60`}>
          {pending ? "Maestro is reading…" : "Send to Maestro"}
        </button>
        {canSpeak ? (
          <button type="button" onClick={toggleMic} disabled={pending} className={ghostButton} aria-pressed={listening}>
            {listening ? "● Stop listening" : "🎙 Say it"}
          </button>
        ) : null}
        <span className="text-xs text-subtle">Paste notes, type, or say it. Maestro keeps your exact words.</span>
      </span>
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
