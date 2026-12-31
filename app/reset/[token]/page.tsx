import Link from "next/link";
import { AuthShell } from "@/app/auth-shell";
import { inputClass, primaryButton } from "@/app/app/ui";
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
          className={inputClass}
        />
      </label>
      {error === "short" ? <p className="text-sm text-warning">Use at least 8 characters.</p> : null}
      {error === "used" ? <p className="text-sm text-warning">This link has been used or has run out.</p> : null}
      <button
        type="submit"
        className={primaryButton}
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
    <AuthShell title="Choose a new password">
      <ResetForm params={params} searchParams={searchParams} />
    </AuthShell>
  );
}
