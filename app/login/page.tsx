import Link from "next/link";
import { Suspense } from "react";
import { ThemeToggle } from "@/app/theme-toggle";
import { login } from "@/app/actions/auth";

async function LoginForm({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <form action={login} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2 text-sm">
        Email
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          className="rounded-lg border border-line-strong bg-field px-3 py-2 outline-none focus:border-subtle"
        />
      </label>
      <label className="flex flex-col gap-2 text-sm">
        <span className="flex items-center justify-between">
          Password
          <Link href="/forgot" className="text-[13px] text-muted underline underline-offset-2 hover:text-fg">
            Forgot password?
          </Link>
        </span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="rounded-lg border border-line-strong bg-field px-3 py-2 outline-none focus:border-subtle"
        />
      </label>
      {error ? <p className="text-sm text-warning">That email or password is wrong.</p> : null}
      <button
        type="submit"
        className="mt-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-on-primary transition hover:bg-primary-hover"
      >
        Sign in
      </button>
    </form>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="mx-auto flex min-h-full w-full max-w-sm flex-1 flex-col justify-center gap-8 px-6 py-16">
      <ThemeToggle className="absolute right-6 top-6" />
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-subtle">
          Maestro
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      </div>
      <Suspense fallback={<p className="text-sm text-subtle">Loading…</p>}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
