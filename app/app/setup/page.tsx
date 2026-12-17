import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { envChecklist, envGroups } from "@/lib/env";
import { currentUser } from "../current-user";
import { Badge, Callout, Card, PageHeader, StatusIcon } from "../ui";

async function Setup() {
  await connection();
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role === "member") redirect("/app");

  const items = envChecklist();
  const required = items.filter((item) => !item.optional);
  const missing = required.filter((item) => !item.set);

  return (
    <>
      <PageHeader
        title="Setup"
        description="Keys the server needs. Values stay in Railway; this page only shows whether each one is set."
        aside={
          <Badge tone={missing.length ? "warning" : "good"}>
            {required.length - missing.length} of {required.length} required set
          </Badge>
        }
      />

      {missing.length > 0 ? (
        <Callout tone="warning" title={`${missing.length} required key${missing.length > 1 ? "s" : ""} missing`}>
          {missing.map((item) => item.key).join(", ")}. Add {missing.length > 1 ? "them" : "it"} in Railway, then redeploy.
        </Callout>
      ) : (
        <Callout tone="good" title="Every required key is set." />
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {envGroups.map((group) => {
          const rows = items.filter((item) => item.group === group.id);
          const ready = rows.every((row) => row.set || row.optional);
          const off = rows.every((row) => row.optional && !row.set);
          return (
            <Card
              key={group.id}
              title={group.label}
              description={group.hint}
              action={
                off ? (
                  <Badge>Not set up</Badge>
                ) : (
                  <Badge tone={ready ? "good" : "warning"}>{ready ? "Ready" : "Incomplete"}</Badge>
                )
              }
              flush
            >
              <ul className="divide-y divide-zinc-800/70">
                {rows.map((row) => (
                  <li key={row.key} className="flex items-start gap-3 px-5 py-3">
                    <StatusIcon
                      kind={row.set ? "check" : row.optional ? "info" : "alert"}
                      className={`mt-0.5 ${row.set ? "text-emerald-400" : row.optional ? "text-zinc-500" : "text-amber-400"}`}
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-mono text-[13px] text-zinc-100">{row.key}</span>
                      <span className="text-xs text-zinc-500">{row.hint}</span>
                    </div>
                    <span className={`text-xs ${row.set ? "text-emerald-400" : row.optional ? "text-zinc-500" : "text-amber-400"}`}>
                      {row.set ? "Set" : row.optional ? "Optional" : "Missing"}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
    </>
  );
}

export default function SetupPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-zinc-900" />}>
      <Setup />
    </Suspense>
  );
}
