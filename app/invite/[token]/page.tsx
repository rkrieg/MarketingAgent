import { AuthShell } from "@/app/auth-shell";
import { inputClass, primaryButton } from "@/app/app/ui";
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
          className={inputClass}
        />
      </label>
      {error === "short" ? <p className="text-sm text-warning">Use at least 8 characters.</p> : null}
      {error === "used" ? <p className="text-sm text-warning">This invite was already used.</p> : null}
      <button
        type="submit"
        className={primaryButton}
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
    <AuthShell title="Join the team">
      <InviteGate params={params} searchParams={searchParams} />
    </AuthShell>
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
