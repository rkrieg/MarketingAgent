import Link from "next/link";
import { primaryButton } from "./app/ui";
import { ThemeToggle } from "./theme-toggle";

const phases = [
  { name: "Advisor", text: "Reads the account each morning and says what to change." },
  { name: "Assistant", text: "Prepares the change. A person approves it before it goes live." },
  { name: "Employee", text: "Acts inside the rules, then says what it did." },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-full w-full max-w-5xl flex-1 flex-col px-4 py-4 md:px-8 md:py-8">
      <header className="flex items-center justify-between">
        <p className="text-sm font-semibold">Maestro</p>
        <div className="flex items-center gap-4">
          <ThemeToggle />
          <Link
            href="/login"
            className="glass inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium"
          >
            Sign in
          </Link>
        </div>
      </header>

      <section className="flex flex-1 flex-col justify-center gap-6 py-24">
        <p className="text-sm text-subtle">Infinity Media</p>
        <div className="flex max-w-2xl flex-col gap-4">
          <h1 className="text-balance text-3xl font-semibold tracking-tight">
            The brain that runs the work.
          </h1>
          <p className="max-w-xl text-xl text-muted">
            Every morning it reads the account and says what should change. The ads stay as they
            are until a person moves them.
          </p>
        </div>
        <Link
          href="/login"
          className={`${primaryButton} w-fit`}
        >
          Sign in
        </Link>
      </section>

      <ol className="grid gap-4 sm:grid-cols-3">
        {phases.map((phase, index) => (
          <li key={phase.name} className="glass flex flex-col gap-2 rounded-2xl p-6">
            <p className="text-sm text-subtle">0{index + 1}</p>
            <p className="text-xl font-semibold tracking-tight">{phase.name}</p>
            <p className="text-sm text-muted">{phase.text}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
