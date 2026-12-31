import Link from "next/link";
import { Suspense } from "react";
import { ThemeToggle } from "@/app/theme-toggle";
import { setNewPassword } from "@/app/actions/auth";
import { findPasswordReset } from "@/lib/users";

async function ResetForm({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const reset = await findPasswordReset(token);

  if (!reset) {
    return (
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-body">This link has been used or has run out. Links work once, for an hour.</p>
        <Link href="/forgot" className="font-medium text-fg underline underline-offset-2">
          Send a new link
        </Link>
      </div>
    );
  }

  return (
    <form action={setNewPassword} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="username" value={reset.email} autoComplete="username" />
      <p className="text-sm text-muted">{reset.email}</p>
      <label className="flex flex-col gap-2 text-sm">
        New password
        <input
          name="password"
          type="password"
          minLength={8}
          required
          autoFocus
          autoComplete="new-password"
          className="rounded-lg border border-line-strong bg-field px-3 py-2 outline-none focus:border-subtle"
        />
      </label>
      {error === "short" ? <p className="text-sm text-warning">Use at least 8 characters.</p> : null}
      {error === "used" ? <p className="text-sm text-warning">This link has been used or has run out.</p> : null}
      <button
        type="submit"
        className="rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-on-primary transition hover:bg-primary-hover"
      >
        Save and sign in
      </button>
    </form>
  );
}

export default function ResetPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="mx-auto flex min-h-full w-full max-w-sm flex-1 flex-col justify-center gap-8 px-6 py-16">
      <ThemeToggle className="absolute right-6 top-6" />
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-subtle">
          Maestro
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
      </div>
      <Suspense fallback={<p className="text-sm text-subtle">Loading…</p>}>
        <ResetForm params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
