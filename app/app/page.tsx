import { Suspense } from "react";
import { connection } from "next/server";
import { invite, logout, removeTeamMember, revokeInvite } from "@/app/actions/auth";
import { readSession, sessionCookie } from "@/lib/auth";
import { envChecklist } from "@/lib/env";
import {
  canCancelInvite,
  canRemoveUser,
  findUser,
  listOpenInvites,
  listTeam,
  rolesYouCanInvite,
} from "@/lib/users";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { LatestBrief } from "./brief-view";

const roleLabel = {
  super_admin: "Super admin",
  admin: "Admin",
  member: "Member",
};

async function SetupStatus({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; invited?: string }>;
}) {
  await connection();
  const jar = await cookies();
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  if (!email) redirect("/login");
  const user = await findUser(email);
  if (!user) redirect("/login");

  const query = await searchParams;
  const inviteRoles = rolesYouCanInvite(user.role);
  const [team, openInvites] = await Promise.all([listTeam(), listOpenInvites()]);
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") ?? "http";
  const items = envChecklist();
  const missing = items.filter((item) => !item.set).length;

  return (
    <>
      {inviteRoles.length > 0 ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-medium">Team</h2>
          <ul className="flex flex-col gap-2">
            {team.map((person) => {
              const removable = canRemoveUser(user, person);
              return (
                <li key={person.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{person.email}</span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="text-zinc-500">{roleLabel[person.role]}</span>
                    {removable ? (
                      <form action={removeTeamMember}>
                        <input type="hidden" name="userId" value={person.id} />
                        <button type="submit" className="text-zinc-400 hover:text-white">
                          Remove
                        </button>
                      </form>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
          {openInvites.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {openInvites.map((item) => (
                <li key={item.id} className="flex flex-col gap-1 text-sm text-zinc-400">
                  <span className="flex items-center justify-between gap-3">
                    <span>
                      {item.email} · {roleLabel[item.role]}
                    </span>
                    {canCancelInvite(user, item) ? (
                      <form action={revokeInvite}>
                        <input type="hidden" name="inviteId" value={item.id} />
                        <button type="submit" className="text-zinc-400 hover:text-white">
                          Cancel
                        </button>
                      </form>
                    ) : null}
                  </span>
                  <span className="break-all text-zinc-200">
                    {proto}://{host}/invite/{item.token}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <form action={invite} className="flex flex-col gap-3">
            <label className="flex flex-col gap-2 text-sm">
              Email
              <input
                name="email"
                type="email"
                required
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 outline-none focus:border-zinc-500"
              />
            </label>
            <label className="flex flex-col gap-2 text-sm">
              Role
              <select
                name="role"
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2"
              >
                {inviteRoles.map((role) => (
                  <option key={role} value={role}>
                    {roleLabel[role]}
                  </option>
                ))}
              </select>
            </label>
            {query.error === "exists" ? (
              <p className="text-sm text-amber-500">That person already has an account.</p>
            ) : null}
            {query.error === "remove" ? (
              <p className="text-sm text-amber-500">You can only remove people below your role.</p>
            ) : null}
            {query.invited ? <p className="text-sm text-emerald-500">Invite ready. Copy the link above.</p> : null}
            <button
              type="submit"
              className="w-fit rounded-full bg-white px-4 py-2 text-sm font-medium text-zinc-950"
            >
              Invite
            </button>
          </form>
        </section>
      ) : null}
      <p className="text-zinc-400">
        {missing === 0
          ? "Every key is set."
          : `${missing} still empty on the server.`}
      </p>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li
            key={item.key}
            className="flex items-start justify-between gap-4 rounded-lg border border-zinc-800 px-4 py-3"
          >
            <div>
              <p className="font-mono text-sm">{item.key}</p>
              <p className="text-sm text-zinc-500">{item.hint}</p>
            </div>
            <span className={item.set ? "text-sm text-emerald-500" : "text-sm text-amber-500"}>
              {item.set ? "Set" : "Empty"}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

async function AccountBar() {
  await connection();
  const jar = await cookies();
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  const user = email ? await findUser(email) : null;
  if (!user) return null;

  return (
    <div className="flex items-center gap-4">
      <p className="text-sm text-zinc-400">
        {user.email} · {roleLabel[user.role]}
      </p>
      <form action={logout}>
        <button type="submit" className="text-sm text-zinc-400 hover:text-white">
          Sign out
        </button>
      </form>
    </div>
  );
}

export default function AppHome({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; invited?: string }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-10 px-6 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="text-sm text-zinc-500">Maestro</p>
          <h1 className="text-2xl font-semibold tracking-tight">The brain that runs the work.</h1>
        </div>
        <Suspense fallback={null}>
          <AccountBar />
        </Suspense>
      </header>
      <Suspense fallback={<p className="text-zinc-500">Loading the latest brief…</p>}>
        <LatestBrief />
      </Suspense>
      <div className="flex w-full max-w-2xl flex-col gap-8 border-t border-zinc-800 pt-10">
        <Suspense fallback={<p className="text-zinc-500">Checking setup…</p>}>
          <SetupStatus searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
