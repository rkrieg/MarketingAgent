import { Suspense } from "react";
import { connection } from "next/server";
import { invite, logout } from "@/app/actions/auth";
import { readSession, sessionCookie } from "@/lib/auth";
import { envChecklist } from "@/lib/env";
import { findUser, listOpenInvites, listTeam, rolesYouCanInvite } from "@/lib/users";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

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
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-zinc-400">
          {user.email} · {roleLabel[user.role]}
        </p>
        <form action={logout}>
          <button type="submit" className="text-sm text-zinc-400 hover:text-white">
            Sign out
          </button>
        </form>
      </div>
      {inviteRoles.length > 0 ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-medium">Team</h2>
          <ul className="flex flex-col gap-2">
            {team.map((person) => (
              <li key={person.id} className="flex justify-between text-sm">
                <span>{person.email}</span>
                <span className="text-zinc-500">{roleLabel[person.role]}</span>
              </li>
            ))}
          </ul>
          {openInvites.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {openInvites.map((item) => (
                <li key={item.id} className="text-sm text-zinc-400">
                  {item.email} · {roleLabel[item.role]} ·{" "}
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
          ? "Every key is set. Next step is the morning brief."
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

export default function AppHome({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; invited?: string }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-12">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500">Maestro</p>
        <h1 className="text-2xl font-semibold tracking-tight">The brain that runs the work.</h1>
      </header>
      <Suspense fallback={<p className="text-zinc-500">Checking setup…</p>}>
        <SetupStatus searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
