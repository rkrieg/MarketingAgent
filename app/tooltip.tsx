import type { ReactNode } from "react";

const place = {
  below: "top-full mt-2",
  // Sidebar: it sits at the top of the screen on phones and at the bottom on desktop.
  sidebar: "top-full mt-2 md:top-auto md:bottom-full md:mt-0 md:mb-2",
};

const line = {
  center: "left-1/2 -translate-x-1/2",
  end: "right-0",
};

export type TooltipSide = keyof typeof place;

// Label for an icon-only button, on hover and keyboard focus.
// Hidden from screen readers, so the button still needs its own accessible name.
export function Tooltip({
  label,
  side = "below",
  align = "center",
  children,
}: {
  label: string;
  side?: TooltipSide;
  align?: keyof typeof line;
  children: ReactNode;
}) {
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        aria-hidden
        className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-lg bg-primary px-2 py-1 text-xs font-medium text-on-primary opacity-0 shadow-[0_8px_24px_var(--glass-shadow)] transition-opacity duration-100 group-hover/tip:opacity-100 group-hover/tip:delay-150 group-has-focus-visible/tip:opacity-100 ${place[side]} ${line[align]}`}
      >
        {label}
      </span>
    </span>
  );
}
