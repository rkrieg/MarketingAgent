import Link from "next/link";
import { Suspense } from "react";
import { ThemeToggle } from "@/app/theme-toggle";
import { requestPasswordReset } from "@/app/actions/auth";

const field = "rounded-lg border border-line-strong bg-field px-3 py-2 outline-none focus:border-subtle";

async function ForgotForm({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;

  if (sent) {
    return (
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-body">
          If that email has a Maestro account, a link to choose a new password is on its way. It works once, for the next hour.
        </p>
        <p className="text-muted">Nothing after a few minutes? Check spam, or ask your admin.</p>
        <Link href="/login" className="font-medium text-fg underline underline-offset-2">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={requestPasswordReset} className="flex flex-col gap-4">
      <p className="text-sm text-muted">Enter the email you sign in with. We&apos;ll send you a link to choose a new password.</p>
      <label className="flex flex-col gap-2 text-sm">
        Email
        <input name="email" type="email" autoComplete="username" required autoFocus className={field} />
      </label>
      <button
        type="submit"
        className="mt-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-on-primary transition hover:bg-primary-hover"
      >
        Send reset link
      </button>
      <Link href="/login" className="text-center text-sm text-muted underline underline-offset-2 hover:text-fg">
        Back to sign in
      </Link>
    </form>
  );
}

export default function ForgotPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  return (
    <main className="mx-auto flex min-h-full w-full max-w-sm flex-1 flex-col justify-center gap-8 px-6 py-16">
      <ThemeToggle className="absolute right-6 top-6" />
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-subtle">
          Maestro
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Forgot your password?</h1>
      </div>
      <Suspense fallback={<p className="text-sm text-subtle">Loading…</p>}>
        <ForgotForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
