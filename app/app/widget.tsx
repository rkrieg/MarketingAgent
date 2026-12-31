import type { ReactNode } from "react";

// A collapsible card. Native <details>, so it opens without JavaScript, by keyboard,
// and browser find-in-page can look inside.
export function Widget({
  title,
  description,
  facts,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  // Shown on the right of the header, open or closed.
  facts?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="glass rounded-2xl">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 rounded-[inherit] px-4 py-4 transition-colors hover:bg-row-hover sm:px-6 [&::-webkit-details-marker]:hidden">
        <svg
          viewBox="0 0 16 16"
          aria-hidden
          className="size-4 shrink-0 text-subtle transition-transform duration-150 in-[details[open]>summary]:rotate-90"
        >
          <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold text-fg [overflow-wrap:anywhere]">{title}</span>
          {description ? <span className="text-sm text-muted">{description}</span> : null}
        </span>
        {facts ? <span className="flex w-full flex-wrap gap-2 pl-8 sm:w-auto sm:pl-0">{facts}</span> : null}
      </summary>
      <div className="overflow-hidden rounded-b-[15px] border-t border-line">{children}</div>
    </details>
  );
}

// Where the numbers come from, under a table.
export function Note({ children }: { children: ReactNode }) {
  return <p className="text-xs text-subtle">{children}</p>;
}
