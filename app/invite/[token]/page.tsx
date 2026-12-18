import Link from "next/link";
import { Suspense } from "react";
import { ThemeToggle } from "@/app/theme-toggle";
import { join } from "@/app/actions/auth";
import { findOpenInvite } from "@/lib/users";

const roleLabel = {
  super_admin: "Super admin",
  admin: "Admin",
  member: "Member",
};

async function InviteForm({
  token,
  searchParams,
}: {
  token: string;
  searchParams: Promise<{ error?: string }>;
}) {
  const invite = await findOpenInvite(token);
  const { error } = await searchParams;

  if (!invite) {
    return <p className="text-sm text-muted">This invite is no longer valid.</p>;
  }

  return (
    <form action={join} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <p className="text-sm text-muted">
        {invite.email} · {roleLabel[invite.role]}
      </p>
      <label className="flex flex-col gap-2 text-sm">
        Choose a password
        <input
          name="password"
          type="password"
          minLength={8}
          required
          autoComplete="new-password"
          className="rounded-lg border border-line-strong bg-field px-3 py-2 outline-none focus:border-subtle"
        />
      </label>
      {error === "short" ? <p className="text-sm text-warning">Use at least 8 characters.</p> : null}
      {error === "used" ? <p className="text-sm text-warning">This invite was already used.</p> : null}
      <button
        type="submit"
        className="rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-on-primary transition hover:bg-primary-hover"
      >
        Join Maestro
      </button>
    </form>
  );
}

export default function InvitePage({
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
        <h1 className="text-2xl font-semibold tracking-tight">Join the team</h1>
      </div>
      <Suspense fallback={<p className="text-sm text-subtle">Loading…</p>}>
        <InviteGate params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function InviteGate({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  return <InviteForm token={token} searchParams={searchParams} />;
}
