import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { listKeys } from "@/lib/connector/keys";
import { CopyButton } from "../copy-button";
import { currentUser } from "../current-user";
import { Card, PageHeader } from "../ui";
import { Keys, type KeyItem } from "./keys";

export const metadata: Metadata = { title: "Claude · Maestro" };

function when(date: Date) {
  return date.toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" });
}

const examples = [
  "Pull today's Maestro brief and tell me what you'd do differently.",
  "The trim on LandmanWife2 is wrong. It just had a bad weekend.",
  "Teach Maestro: don't change budgets on weekends, and give new video ad sets 5 days before turning them off.",
  "Here are my notes on how I run budgets. Teach Maestro all of it.",
  "What has Maestro learned from me so far? Anything it needs me to decide?",
];

async function ClaudeBody() {
  const user = await currentUser();
  if (!user) return null;

  const head = await headers();
  const host = head.get("x-forwarded-host") ?? head.get("host") ?? "";
  const proto = head.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const url = `${proto}://${host}/api/mcp`;

  const keys: KeyItem[] = (await listKeys(user.id)).map((key) => ({
    id: key.id,
    hint: key.hint,
    meta: `Made ${when(key.createdAt)} · ${key.lastUsedAt ? `Last used ${when(key.lastUsedAt)}` : "Not used yet"}`,
  }));

  const step = "flex gap-4 text-sm text-body";
  const num = "grid size-6 shrink-0 place-items-center rounded-full bg-raised text-xs font-semibold text-fg";

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      {/* Left: setting it up. */}
      <div className="flex min-w-0 flex-col gap-6">
      <Card title="Connect Maestro to your Claude" description="Once, about a minute. Works on the Claude website and the desktop app.">
        <ol className="flex flex-col gap-4">
          <li className={step}>
            <span className={num}>1</span>
            <span>Make a key below and copy it.</span>
          </li>
          <li className={step}>
            <span className={num}>2</span>
            <span>
              In Claude, open{" "}
              <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer" className="font-medium text-fg underline underline-offset-2">
                Connectors
              </a>
              , click <b className="font-medium text-fg">+ Add</b>, then <b className="font-medium text-fg">Add custom connector</b>.
            </span>
          </li>
          <li className={step}>
            <span className={num}>3</span>
            <span className="flex min-w-0 flex-col gap-2">
              <span>
                Name it <b className="font-medium text-fg">Maestro</b> and paste this address, then click <b className="font-medium text-fg">Continue</b>:
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <code className="rounded-lg border border-line-strong bg-field px-4 py-2 font-mono text-sm text-fg [overflow-wrap:anywhere]">{url}</code>
                <CopyButton value={url} label="Copy address" />
              </span>
            </span>
          </li>
          <li className={step}>
            <span className={num}>4</span>
            <span>
              For sign-in, pick <b className="font-medium text-fg">API key</b>, paste your key, keep{" "}
              <b className="font-medium text-fg">Send as: Authorization: Bearer</b>, and click <b className="font-medium text-fg">Add</b>.
            </span>
          </li>
          <li className={step}>
            <span className={num}>5</span>
            <span>
              In a chat, click <b className="font-medium text-fg">+</b>, then <b className="font-medium text-fg">Plugins</b>, then <b className="font-medium text-fg">Connectors</b>, and turn Maestro on. Claude asks before saving feedback or lessons the first time; pick{" "}
              <b className="font-medium text-fg">Allow always</b> to skip that.
            </span>
          </li>
        </ol>
      </Card>

      <Card title="Your keys" description="Each key works only for you. Feedback and lessons you give in Claude are saved under your name. The same key also connects the Maestro Chrome extension. Remove a key to stop it working." flush>
        <Keys keys={keys} />
      </Card>
      </div>

      {/* Right: using it. */}
      <div className="flex min-w-0 flex-col gap-6">
      <Card title="Teach Maestro from Claude" description="Tell Claude how you run budgets, and Maestro learns it. No forms.">
        <ol className="flex flex-col gap-4">
          <li className={step}>
            <span className={num}>1</span>
            <span>
              Start with <b className="font-medium text-fg">“Teach Maestro:”</b> and say how you want things done, or paste your notes. Claude passes your exact words.
            </span>
          </li>
          <li className={step}>
            <span className={num}>2</span>
            <span>Maestro turns them into lessons and follows them in every brief after that.</span>
          </li>
          <li className={step}>
            <span className={num}>3</span>
            <span>If something clashes with a lesson it already has, Claude asks you which one to keep.</span>
          </li>
          <li className={step}>
            <span className={num}>4</span>
            <span>Something just for today or this week? It goes on today&apos;s calls as 👍 or 👎, not a lesson for good.</span>
          </li>
        </ol>
        <p className="mt-4 text-sm text-muted">
          Your words are saved word for word. See what Maestro learned on the{" "}
          <Link href="/app/lessons" className="font-medium text-fg underline underline-offset-2">
            Lessons page
          </Link>
          .
        </p>
      </Card>

      <Card title="Things to say" description="Talk normally. Claude knows when to save a reaction to a call and when to teach Maestro a lesson.">
        <ul className="flex flex-col gap-2">
          {examples.map((example) => (
            <li key={example} className="rounded-lg bg-raised px-4 py-2 text-sm text-body">
              “{example}”
            </li>
          ))}
        </ul>
      </Card>
      </div>
    </div>
  );
}

export default function ClaudePage() {
  return (
    <div className="flex max-w-7xl flex-col gap-6">
      <PageHeader title="Claude" description="Use Maestro inside your own Claude chat: read the brief, react to its calls, and teach it how you run budgets." />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-raised" />}>
        <ClaudeBody />
      </Suspense>
    </div>
  );
}
