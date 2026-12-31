"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { Tooltip, type TooltipSide } from "./tooltip";

type Theme = "system" | "light" | "dark";

const KEY = "theme";
const CHANGED = "maestro:theme";

// The highlight is pure CSS off <html data-theme>, so it is right before React loads.
const options: { value: Theme; label: string; icon: string; on: string }[] = [
  {
    value: "system",
    label: "System",
    icon: "M2.5 3.5h11v7h-11zM6 13h4M8 10.5V13",
    on: "in-data-[theme=system]:bg-thumb in-data-[theme=system]:text-fg in-data-[theme=system]:shadow-[0_2px_8px_var(--glass-shadow)]",
  },
  {
    value: "light",
    label: "Light",
    icon: "M8 10.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM8 1.75v1.5M8 12.75v1.5M14.25 8h-1.5M3.25 8h-1.5M12.4 3.6l-1.05 1.05M4.65 11.35L3.6 12.4M12.4 12.4l-1.05-1.05M4.65 4.65L3.6 3.6",
    on: "in-data-[theme=light]:bg-thumb in-data-[theme=light]:text-fg in-data-[theme=light]:shadow-[0_2px_8px_var(--glass-shadow)]",
  },
  {
    value: "dark",
    label: "Dark",
    icon: "M13.25 9.5A5.75 5.75 0 016.5 2.75a5.75 5.75 0 106.75 6.75z",
    on: "in-data-[theme=dark]:bg-thumb in-data-[theme=dark]:text-fg in-data-[theme=dark]:shadow-[0_2px_8px_var(--glass-shadow)]",
  },
];

function read(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

function apply(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
}

function choose(theme: Theme) {
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage is blocked. The choice still holds until the page reloads.
  }
  apply(theme);
  window.dispatchEvent(new Event(CHANGED));
}

function current(): Theme {
  const theme = document.documentElement.getAttribute("data-theme");
  return theme === "light" || theme === "dark" ? theme : "system";
}

function subscribe(onChange: () => void) {
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key !== KEY && event.key !== null) return;
    apply(read());
    onChange();
  };
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", fromOtherTab);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", fromOtherTab);
  };
}

export function ThemeToggle({ className = "", tooltip = "below" }: { className?: string; tooltip?: TooltipSide }) {
  const theme = useSyncExternalStore(subscribe, current, () => "system" as Theme);

  // React's dev remount resets <html> to its server attributes. No-op in production.
  useLayoutEffect(() => {
    const saved = read();
    if (saved !== "system") apply(saved);
  }, []);

  return (
    <div role="group" aria-label="Theme" className={`inline-flex shrink-0 gap-1 rounded-lg bg-raised p-1 ${className}`}>
      {options.map((option) => (
        <Tooltip key={option.value} label={option.label} side={tooltip}>
          <button
            type="button"
            aria-label={option.label}
            aria-pressed={theme === option.value}
            onClick={() => choose(option.value)}
            className={`grid size-8 place-items-center rounded-lg text-subtle hover:text-fg ${option.on}`}
          >
            <svg viewBox="0 0 16 16" aria-hidden className="size-4">
              <path
                d={option.icon}
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
          </button>
        </Tooltip>
      ))}
    </div>
  );
}
