import type { ReactNode } from "react";

// Small shared pieces for the signed-in app. Dark surface, hairline borders,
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
        {eyebrow ? <p className="text-sm font-medium text-zinc-400">{eyebrow}</p> : null}
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">{title}</h1>
        {description ? <p className="text-sm text-zinc-400">{description}</p> : null}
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
  children: ReactNode;
  flush?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border border-zinc-800 bg-zinc-900/40">
      {title ? (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800 px-5 py-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-[15px] font-semibold text-zinc-100">{title}</h2>
            {description ? <p className="text-[13px] leading-relaxed text-zinc-400">{description}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}

type Tone = "neutral" | "good" | "warning" | "critical" | "info" | "accent";

const toneClass: Record<Tone, string> = {
  neutral: "border-zinc-700 bg-zinc-800/60 text-zinc-300",
  good: "border-emerald-800/70 bg-emerald-950/60 text-emerald-300",
  warning: "border-amber-800/70 bg-amber-950/50 text-amber-300",
  critical: "border-red-800/70 bg-red-950/50 text-red-300",
  info: "border-sky-800/70 bg-sky-950/50 text-sky-300",
  accent: "border-violet-800/70 bg-violet-950/50 text-violet-300",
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
    warning: { box: "border-amber-800/60 bg-amber-950/30", text: "text-amber-300", icon: "alert" as const },
    critical: { box: "border-red-800/60 bg-red-950/30", text: "text-red-300", icon: "x" as const },
    good: { box: "border-emerald-800/60 bg-emerald-950/30", text: "text-emerald-300", icon: "check" as const },
    info: { box: "border-sky-800/60 bg-sky-950/30", text: "text-sky-300", icon: "info" as const },
  }[tone];
  return (
    <div className={`flex gap-3 rounded-xl border px-4 py-3.5 ${styles.box}`}>
      <StatusIcon kind={styles.icon} className={`mt-0.5 ${styles.text}`} />
      <div className="flex min-w-0 flex-col gap-1">
        <p className={`text-sm font-medium ${styles.text}`}>{title}</p>
        {children ? <div className="text-[13px] leading-relaxed text-zinc-300">{children}</div> : null}
      </div>
    </div>
  );
}

export const inputClass =
  "h-9 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-zinc-400";

export const primaryButton =
  "inline-flex h-9 items-center justify-center rounded-lg bg-zinc-50 px-4 text-sm font-medium text-zinc-950 transition hover:bg-white";

export const ghostButton =
  "inline-flex h-8 items-center justify-center rounded-md px-2.5 text-[13px] text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100";
