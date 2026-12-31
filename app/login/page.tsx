import Link from "next/link";
import { AuthShell } from "@/app/auth-shell";
import { inputClass, primaryButton } from "@/app/app/ui";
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
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-2 text-sm">
        <span className="flex items-center justify-between">
          Password
          <Link href="/forgot" className="text-sm text-muted underline underline-offset-2 hover:text-fg">
            Forgot password?
          </Link>
        </span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </label>
      {error ? <p className="text-sm text-warning">That email or password is wrong.</p> : null}
      <button
        type="submit"
        className={`${primaryButton} mt-2`}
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
    <AuthShell title="Sign in">
      <LoginForm searchParams={searchParams} />
    </AuthShell>
  );
}
