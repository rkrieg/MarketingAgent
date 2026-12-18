import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { invite, removeTeamMember, revokeInvite } from "@/app/actions/auth";
import { canCancelInvite, canRemoveUser, listOpenInvites, listTeam, rolesYouCanInvite, type Role } from "@/lib/users";
import { CopyButton } from "../copy-button";
import { currentUser, roleLabel } from "../current-user";
import { Badge, Callout, Card, PageHeader, ghostButton, inputClass, primaryButton } from "../ui";

const roleTone: Record<Role, "accent" | "info" | "neutral"> = {
  super_admin: "accent",
  admin: "info",
  member: "neutral",
};

function joined(date: Date) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

async function Team({ searchParams }: { searchParams: Promise<{ error?: string; invited?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");

  const query = await searchParams;
  const inviteRoles = rolesYouCanInvite(user.role);
  const [team, openInvites] = await Promise.all([listTeam(), listOpenInvites()]);
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") ?? "http";
  const linkFor = (token: string) => `${proto}://${host}/invite/${token}`;

  return (
    <>
      <PageHeader
        title="Team"
        description="Everyone who can sign in to Maestro. You can remove people below your role."
        aside={<Badge>{team.length} {team.length === 1 ? "person" : "people"}</Badge>}
      />

      {query.invited ? (
        <Callout tone="good" title="Invite ready">
          Send this link. It works once.
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all rounded-md bg-field px-2 py-1 text-xs text-body">{linkFor(query.invited)}</code>
            <CopyButton value={linkFor(query.invited)} />
          </div>
        </Callout>
      ) : null}
      {query.error === "exists" ? <Callout tone="warning" title="That person already has an account." /> : null}
      {query.error === "remove" ? <Callout tone="warning" title="You can only remove people below your role." /> : null}
      {query.error === "role" ? <Callout tone="warning" title="You can't invite that role." /> : null}

      {inviteRoles.length > 0 ? (
        <Card title="Invite someone" description="They get a one-time link to set a password.">
          <form action={invite} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1.5 text-[13px] text-muted">
              Email
              <input name="email" type="email" required placeholder="name@company.com" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] text-muted sm:w-44">
              Role
              <select name="role" defaultValue={inviteRoles.at(-1)} className={inputClass}>
                {inviteRoles.map((role) => (
                  <option key={role} value={role}>
                    {roleLabel[role]}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={primaryButton}>
              Send invite
            </button>
          </form>
        </Card>
      ) : null}

      <Card title="Members" flush>
        <ul className="divide-y divide-line">
          {team.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 sm:flex-nowrap">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-xs font-semibold uppercase text-body">
                {person.email.slice(0, 1)}
              </span>
              <div className="flex min-w-0 basis-[calc(100%-2.75rem)] flex-col sm:flex-1">
                <span className="truncate text-sm text-fg">
                  {person.email}
                  {person.id === user.id ? <span className="text-subtle"> (you)</span> : null}
                </span>
                <span className="text-xs text-subtle">Joined {joined(person.createdAt)}</span>
              </div>
              <div className="ml-11 sm:ml-0">
                <Badge tone={roleTone[person.role]}>{roleLabel[person.role]}</Badge>
              </div>
              <div className="ml-auto text-right sm:ml-0 sm:w-20">
                {canRemoveUser(user, person) ? (
                  <form action={removeTeamMember}>
                    <input type="hidden" name="userId" value={person.id} />
                    <button type="submit" className={`${ghostButton} hover:text-critical`}>
                      Remove
                    </button>
                  </form>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Pending invites" description={openInvites.length ? undefined : "No open invites."} flush>
        {openInvites.length > 0 ? (
          <ul className="divide-y divide-line">
            {openInvites.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-fg">{item.email}</span>
                  <span className="text-xs text-subtle">Invited {joined(item.createdAt)}</span>
                </div>
                <Badge tone={roleTone[item.role]}>{roleLabel[item.role]}</Badge>
                <CopyButton value={linkFor(item.token)} />
                {canCancelInvite(user, item) ? (
                  <form action={revokeInvite}>
                    <input type="hidden" name="inviteId" value={item.id} />
                    <button type="submit" className={`${ghostButton} hover:text-critical`}>
                      Cancel
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    </>
  );
}

export default function TeamPage({ searchParams }: { searchParams: Promise<{ error?: string; invited?: string }> }) {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-raised" />}>
        <Team searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
