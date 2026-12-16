import Link from "next/link";
import { Suspense } from "react";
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
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 outline-none focus:border-zinc-500"
        />
      </label>
      <label className="flex flex-col gap-2 text-sm">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 outline-none focus:border-zinc-500"
        />
      </label>
      {error ? <p className="text-sm text-amber-500">That email or password is wrong.</p> : null}
      <button
        type="submit"
        className="mt-2 rounded-full bg-white px-4 py-2.5 text-sm font-medium text-zinc-950"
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
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-zinc-500">
          Maestro
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
