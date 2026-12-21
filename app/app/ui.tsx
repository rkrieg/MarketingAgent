import type { ReactNode } from "react";

// Small shared pieces for the signed-in app. Theme tokens from globals.css, hairline borders,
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
      <div className="flex min-w-0 flex-col gap-1.5">
        {eyebrow ? <p className="text-sm font-medium text-muted">{eyebrow}</p> : null}
        <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
        {description ? <p className="text-sm text-muted">{description}</p> : null}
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
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  flush?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border border-line bg-surface">
      {title ? (
        <div className={`flex flex-wrap items-start justify-between gap-3 px-5 py-4 ${children ? "border-b border-line" : ""}`}>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
            {description ? <p className="text-[13px] leading-relaxed text-muted">{description}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children ? <div className={flush ? `overflow-hidden rounded-b-[11px] ${title ? "" : "rounded-t-[11px]"}` : "p-5"}>{children}</div> : null}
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
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none ${toneClass[tone]}`}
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
    warning: { box: "border-warning-line bg-warning-bg", text: "text-warning", icon: "alert" as const },
    critical: { box: "border-critical-line bg-critical-bg", text: "text-critical", icon: "x" as const },
    good: { box: "border-good-line bg-good-bg", text: "text-good", icon: "check" as const },
    info: { box: "border-info-line bg-info-bg", text: "text-info", icon: "info" as const },
  }[tone];
  return (
    <div className={`flex gap-3 rounded-xl border px-4 py-3.5 ${styles.box}`}>
      <StatusIcon kind={styles.icon} className={`mt-0.5 ${styles.text}`} />
      <div className="flex min-w-0 flex-col gap-1">
        <p className={`text-sm font-medium ${styles.text}`}>{title}</p>
        {children ? <div className="text-[13px] leading-relaxed text-body">{children}</div> : null}
      </div>
    </div>
  );
}

export const inputClass =
  "h-9 rounded-lg border border-line-strong bg-field px-3 text-sm text-fg outline-none transition placeholder:text-subtle focus:border-subtle";

export const primaryButton =
  "inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-on-primary transition hover:bg-primary-hover";

export const ghostButton =
  "inline-flex h-8 items-center justify-center rounded-md px-2.5 text-[13px] text-muted transition hover:bg-raised hover:text-fg";
