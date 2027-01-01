"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

// The time in the viewer's own time zone. The server doesn't know it, so it shows UTC until the browser takes over.
export function LocalTime({ iso }: { iso: string }) {
  const local = useSyncExternalStore(noop, () => true, () => false);
  const date = new Date(iso);
  const text = local
    ? date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" })
    : `${iso.slice(0, 16).replace("T", " ")} UTC`;
  return (
    <time dateTime={iso} title={date.toISOString()} className="tabular-nums">
      {text}
    </time>
  );
}
