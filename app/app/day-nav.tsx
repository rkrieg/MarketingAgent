"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { Tooltip } from "@/app/tooltip";
import { longDay } from "./format";
import { inputClass } from "./ui";

const step =
  "grid size-9 place-items-center rounded-lg border border-line-strong bg-field text-body transition hover:bg-raised hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-field";

// Moves between saved briefs. `days` run newest first. The open tab stays open.
export function DayNav({ days, day }: { days: string[]; day: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const at = day ? days.indexOf(day) : -1;

  const go = (next: string) => {
    const params = new URLSearchParams(window.location.search);
    if (next === days[0]) params.delete("date");
    else params.set("date", next);
    const query = params.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  };

  const arrow = (label: string, target: string | undefined, path: string) => (
    <Tooltip label={label}>
      <button type="button" aria-label={label} className={step} disabled={!target || pending} onClick={() => target && go(target)}>
        <svg viewBox="0 0 16 16" aria-hidden className="size-4">
          <path d={path} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
      </button>
    </Tooltip>
  );

  return (
    <div aria-busy={pending} className={`flex items-center gap-1.5 transition-opacity ${pending ? "opacity-60" : ""}`}>
      {arrow("Older brief", at >= 0 ? days[at + 1] : undefined, "M10 3.5L5.5 8l4.5 4.5")}
      <select
        aria-label="Brief date"
        value={day ?? ""}
        disabled={pending}
        onChange={(event) => go(event.target.value)}
        className={`${inputClass} min-w-[170px]`}
      >
        {at < 0 ? <option value={day ?? ""}>Pick a date</option> : null}
        {days.map((value, index) => (
          <option key={value} value={value}>
            {longDay(value)}
            {index === 0 ? " · Latest" : ""}
          </option>
        ))}
      </select>
      {arrow("Newer brief", at > 0 ? days[at - 1] : undefined, "M6 3.5L10.5 8 6 12.5")}
    </div>
  );
}
