import { Suspense } from "react";
import { connection } from "next/server";
import { logout } from "@/app/actions/auth";
import { readSession, sessionCookie } from "@/lib/auth";
import { envChecklist } from "@/lib/env";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

async function SetupStatus() {
  await connection();
  const jar = await cookies();
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  if (!email) redirect("/login");

  const items = envChecklist();
  const missing = items.filter((item) => !item.set).length;

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-zinc-400">{email}</p>
        <form action={logout}>
          <button type="submit" className="text-sm text-zinc-400 hover:text-white">
            Sign out
          </button>
        </form>
      </div>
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

export default function AppHome() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-12">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500">Maestro</p>
        <h1 className="text-2xl font-semibold tracking-tight">The brain that runs the work.</h1>
      </header>
      <Suspense fallback={<p className="text-zinc-500">Checking setup…</p>}>
        <SetupStatus />
      </Suspense>
    </main>
  );
}
