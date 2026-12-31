import type { ReactNode } from "react";

// Small shared pieces for the signed-in app. Glass and theme tokens from globals.css,
// tabular numbers only inside tables.

export function PageHeader({
  eyebrow,
  title,
  description,
  aside,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        {eyebrow ? <p className="text-sm font-medium text-muted">{eyebrow}</p> : null}
        <h1 className="text-3xl font-semibold tracking-tight text-balance text-fg [overflow-wrap:anywhere]">{title}</h1>
        {description ? <p className="max-w-3xl text-sm text-muted">{description}</p> : null}
      </div>
      {aside ? <div className="flex flex-wrap items-center gap-2">{aside}</div> : null}
    </header>
  );
}

export function Card({
  title,
  description,
  action,
  children,
  flush = false,
  still = false,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  flush?: boolean;
  // No live blur. For pages that list many cards.
  still?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className={`scroll-mt-20 rounded-2xl ${still ? "glass-still" : "glass"}`}>
      {title ? (
        <div className={`flex flex-wrap items-start justify-between gap-4 px-4 py-4 sm:px-6 ${children ? "border-b border-line" : ""}`}>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-xl font-semibold tracking-tight text-fg">{title}</h2>
            {description ? <p className="text-sm text-muted">{description}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children ? <div className={flush ? `overflow-hidden rounded-b-[15px] ${title ? "" : "rounded-t-[15px]"}` : "p-4 sm:p-6"}>{children}</div> : null}
    </section>
  );
}

type Tone = "neutral" | "good" | "warning" | "critical" | "info" | "accent";

const toneClass: Record<Tone, string> = {
  neutral: "border-line-strong bg-raised text-body",
  good: "border-good-line bg-good-bg text-good",
  warning: "border-warning-line bg-warning-bg text-warning",
  critical: "border-critical-line bg-critical-bg text-critical",
  info: "border-info-line bg-info-bg text-info",
  accent: "border-accent-line bg-accent-bg text-accent",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center h-6 gap-1 whitespace-nowrap rounded-lg border px-2 text-xs font-medium ${toneClass[tone]}`}
    >
      {children}
    </span>
  );
}

const iconPath = {
  check: "M3.5 8.5l3 3 6-7",
  alert: "M8 4.5v4M8 11.25v.01",
  x: "M5 5l6 6M11 5l-6 6",
  info: "M8 7.25v4M8 4.75v.01",
};

export function StatusIcon({ kind, className = "" }: { kind: keyof typeof iconPath; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={`size-4 shrink-0 ${className}`}>
      <circle cx="8" cy="8" r="7" fill="currentColor" opacity="0.16" />
      <path d={iconPath[kind]} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Callout({
  tone,
  title,
  children,
}: {
  tone: "warning" | "critical" | "good" | "info";
  title: ReactNode;
  children?: ReactNode;
}) {
  const styles = {
    warning: { box: "border-warning-line [--tint:var(--warning-bg)]", text: "text-warning", icon: "alert" as const },
    critical: { box: "border-critical-line [--tint:var(--critical-bg)]", text: "text-critical", icon: "x" as const },
    good: { box: "border-good-line [--tint:var(--good-bg)]", text: "text-good", icon: "check" as const },
    info: { box: "border-info-line [--tint:var(--info-bg)]", text: "text-info", icon: "info" as const },
  }[tone];
  return (
    <div className={`flex gap-4 rounded-2xl border p-4 ${styles.box} ${styles.text} glass-tint`}>
      <StatusIcon kind={styles.icon} className={`mt-1 ${styles.text}`} />
      <div className="flex min-w-0 flex-col gap-1">
        <p className={`text-sm font-medium ${styles.text}`}>{title}</p>
        {children ? <div className="text-sm text-body">{children}</div> : null}
      </div>
    </div>
  );
}

export const inputClass =
  "h-10 rounded-lg border border-line-strong bg-field px-4 text-sm text-fg outline-none transition placeholder:text-subtle focus:border-subtle focus:ring-4 focus:ring-raised";

const primaryBase =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-on-primary shadow-[0_8px_24px_var(--glass-shadow)] transition hover:bg-primary-hover";

export const primaryButton = `${primaryBase} h-10`;
export const smallPrimaryButton = `${primaryBase} h-8`;

const ghostBase = "inline-flex h-8 items-center justify-center rounded-lg px-2 text-sm text-muted transition hover:bg-raised";

export const ghostButton = `${ghostBase} hover:text-fg`;
export const dangerButton = `${ghostBase} hover:text-critical`;

// A row of choices in a glass bar: the brief's tabs and the status filter in History.
export const segmentBar = "flex gap-1 overflow-x-auto rounded-2xl p-1 [scrollbar-width:none]";
export const segment = (on: boolean) =>
  `flex h-10 shrink-0 items-center gap-2 rounded-lg px-4 text-sm transition-colors focus-visible:-outline-offset-2 ${
    on ? "bg-thumb font-medium text-fg shadow-[0_2px_8px_var(--glass-shadow)]" : "text-muted hover:bg-raised hover:text-fg"
  }`;
