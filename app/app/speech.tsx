"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ghostButton } from "./ui";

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

/** Appends what the person says to a text box. canSpeak is false on the server and in browsers without speech-to-text. */
export function useSpeech(setText: (update: (current: string) => string) => void) {
  const [listening, setListening] = useState(false);
  const canSpeak = useSyncExternalStore(noSubscribe, () => speechClass() !== null, () => false);
  const recognition = useRef<Recognition | null>(null);

  useEffect(() => () => recognition.current?.stop(), []);

  const stop = () => recognition.current?.stop();

  const toggle = () => {
    if (listening) {
      stop();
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
      if (heard.trim()) setText((current) => `${current}${current && !current.endsWith(" ") ? " " : ""}${heard.trim()}`);
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recognition.current = r;
    r.start();
    setListening(true);
  };

  return { canSpeak, listening, toggle, stop };
}

export function MicButton({ speech, disabled }: { speech: ReturnType<typeof useSpeech>; disabled?: boolean }) {
  if (!speech.canSpeak) return null;
  return (
    <button type="button" onClick={speech.toggle} disabled={disabled} className={ghostButton} aria-pressed={speech.listening}>
      {speech.listening ? "● Stop listening" : "🎙 Say it"}
    </button>
  );
}
