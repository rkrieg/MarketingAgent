import { Suspense } from "react";
import { connection } from "next/server";
import { envChecklist } from "@/lib/env";

async function SetupStatus() {
  await connection();
  const items = envChecklist();
  const missing = items.filter((item) => !item.set).length;

  return (
    <>
      <p className="text-zinc-600 dark:text-zinc-400">
        {missing === 0
          ? "Every key is set. Next step is the morning brief."
          : `${missing} still empty. Paste them in .env, restart the dev server, and refresh.`}
      </p>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li
            key={item.key}
            className="flex items-start justify-between gap-4 rounded-lg border border-zinc-200 px-4 py-3 dark:border-zinc-800"
          >
            <div>
              <p className="font-mono text-sm">{item.key}</p>
              <p className="text-sm text-zinc-500">{item.hint}</p>
            </div>
            <span className={item.set ? "text-sm text-emerald-600" : "text-sm text-amber-600"}>
              {item.set ? "Set" : "Empty"}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Home() {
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
