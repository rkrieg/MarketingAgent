"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, type KeyboardEvent, type ReactNode } from "react";

export type BriefTab = {
  id: string;
  label: string;
  count?: number;
  tone?: "neutral" | "warning" | "critical";
  panel: ReactNode;
};

const countTone = {
  neutral: "bg-raised text-body",
  warning: "bg-warning-bg text-warning ring-1 ring-warning-line",
  critical: "bg-critical-bg text-critical ring-1 ring-critical-line",
};

// The tab lives in the URL, so a reload, the back button and a shared link all land on it.
// pushState keeps the switch instant: every panel is already on the page.
// Other parameters, like the date, stay as they are.
function show(pathname: string, id: string | null) {
  const params = new URLSearchParams(window.location.search);
  if (id) params.set("tab", id);
  else params.delete("tab");
  const query = params.toString();
  window.history.pushState(null, "", query ? `${pathname}?${query}` : pathname);
}

export function BriefTabs({ tabs }: { tabs: BriefTab[] }) {
  const pathname = usePathname();
  const wanted = useSearchParams().get("tab");
  const active = tabs.find((tab) => tab.id === wanted) ?? tabs[0];

  // On a phone the row scrolls sideways. Keep the open tab in sight, also after a reload or the back button.
  useEffect(() => {
    document.getElementById(`tab-${active.id}`)?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active.id]);

  const open = (index: number) => {
    const tab = tabs[index];
    if (tab.id !== active.id) show(pathname, index === 0 ? null : tab.id);
    document.getElementById(`tab-${tab.id}`)?.focus({ preventScroll: true });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const at = tabs.indexOf(active);
    const next = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[
      event.key
    ];
    if (next === undefined) return;
    event.preventDefault();
    open(next);
  };

  return (
    <div className="flex flex-col gap-6">
      <div
        role="tablist"
        aria-label="Brief"
        onKeyDown={onKeyDown}
        className="sticky top-0 z-20 -mx-5 flex gap-5 overflow-x-auto border-b border-line bg-canvas px-5 md:mx-0 md:gap-6 md:px-0"
      >
        {tabs.map((tab, index) => {
          const on = tab.id === active.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`panel-${tab.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => open(index)}
              className={`flex shrink-0 items-center gap-2 border-b-2 py-3 text-sm transition-colors focus-visible:-outline-offset-2 ${
                on ? "border-fg font-medium text-fg" : "border-transparent text-muted hover:text-fg"
              }`}
            >
              {tab.label}
              {tab.count ? (
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums ${countTone[tab.tone ?? "neutral"]}`}>
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div key={tab.id} id={`panel-${tab.id}`} role="tabpanel" aria-labelledby={`tab-${tab.id}`} hidden={tab.id !== active.id}>
          {tab.panel}
        </div>
      ))}
    </div>
  );
}

// A link from inside one panel to another.
export function TabLink({ to, children }: { to: string; children: ReactNode }) {
  const pathname = usePathname();
  return (
    <button type="button" onClick={() => show(pathname, to)} className="font-medium underline underline-offset-2">
      {children}
    </button>
  );
}
