"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Callout } from "../ui";

// Shows that Maestro is learning right now, and reloads the page every few seconds until it is done,
// so new lessons appear without a refresh.
export function LearningStatus({ running, startedMinutesAgo, last }: { running: string | null; startedMinutesAgo: number; last: string | null }) {
  const router = useRouter();

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => router.refresh(), 10_000);
    return () => clearInterval(timer);
  }, [running, router]);

  if (running) {
    const ago = startedMinutesAgo < 1 ? "just now" : `${startedMinutesAgo} min ago`;
    return (
      <Callout tone="info" title={`Maestro is learning ${running}. Started ${ago}.`}>
        It takes a few minutes. New lessons show up here by themselves.
      </Callout>
    );
  }
  return last ? <p className="text-xs text-subtle">{last}</p> : null;
}
