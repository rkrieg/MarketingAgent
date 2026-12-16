import Link from "next/link";

const phases = [
  { name: "Advisor", text: "Reads the account each morning and says what to change." },
  { name: "Assistant", text: "Prepares the change. A person approves it before it goes live." },
  { name: "Employee", text: "Acts inside the rules, then says what it did." },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-full w-full max-w-5xl flex-1 flex-col px-6 py-8">
      <header className="flex items-center justify-between">
        <p className="text-sm font-medium tracking-wide">Maestro</p>
        <Link
          href="/login"
          className="rounded-full border border-zinc-700 px-4 py-2 text-sm hover:border-zinc-400"
        >
          Sign in
        </Link>
      </header>

      <section className="flex flex-1 flex-col justify-center gap-8 py-24">
        <p className="text-sm text-zinc-500">Infinity Media</p>
        <div className="flex max-w-2xl flex-col gap-5">
          <h1 className="text-5xl font-semibold tracking-tight sm:text-6xl">
            The brain that runs the work.
          </h1>
          <p className="max-w-xl text-lg leading-8 text-zinc-400">
            Every morning it reads the account and says what should change. The ads stay as they
            are until a person moves them.
          </p>
        </div>
        <Link
          href="/login"
          className="w-fit rounded-full bg-white px-5 py-2.5 text-sm font-medium text-zinc-950"
        >
          Sign in
        </Link>
      </section>

      <ol className="grid gap-px overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-800 sm:grid-cols-3">
        {phases.map((phase, index) => (
          <li key={phase.name} className="flex flex-col gap-2 bg-zinc-950 p-5">
            <p className="text-sm text-zinc-500">0{index + 1}</p>
            <p className="font-medium">{phase.name}</p>
            <p className="text-sm leading-6 text-zinc-400">{phase.text}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
