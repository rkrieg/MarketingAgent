import Link from "next/link";
import { Suspense } from "react";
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
    return <p className="text-sm text-zinc-400">This invite is no longer valid.</p>;
  }

  return (
    <form action={join} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <p className="text-sm text-zinc-400">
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
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 outline-none focus:border-zinc-500"
        />
      </label>
      {error === "short" ? <p className="text-sm text-amber-500">Use at least 8 characters.</p> : null}
      {error === "used" ? <p className="text-sm text-amber-500">This invite was already used.</p> : null}
      <button
        type="submit"
        className="rounded-full bg-white px-4 py-2.5 text-sm font-medium text-zinc-950"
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
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-zinc-500">
          Maestro
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Join the team</h1>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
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
