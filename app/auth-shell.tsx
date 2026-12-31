import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ThemeToggle } from "./theme-toggle";

// The glass card around sign in, forgot, reset and invite.
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-full w-full max-w-md flex-1 flex-col justify-center px-4 py-24">
      <ThemeToggle className="absolute right-4 top-4 md:right-8 md:top-8" />
      <div className="glass flex flex-col gap-8 rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col gap-4">
          <Link href="/" className="flex w-fit items-center gap-2 text-sm font-medium text-muted hover:text-fg">
            <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-primary font-bold text-on-primary">
              M
            </span>
            Maestro
          </Link>
          <h1 className="text-balance text-3xl font-semibold tracking-tight">{title}</h1>
        </div>
        <Suspense fallback={<p className="text-sm text-subtle">Loading…</p>}>{children}</Suspense>
      </div>
    </main>
  );
}
