import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions/auth";
import { currentUser, roleLabel } from "./current-user";
import { Nav, type NavItem } from "./nav";

const baseNav: NavItem[] = [
  { href: "/app", label: "Brief", icon: "brief" },
  { href: "/app/team", label: "Team", icon: "team" },
];

async function SidebarBody() {
  const user = await currentUser();
  if (!user) redirect("/login");

  const items = user.role === "member" ? baseNav : [...baseNav, { href: "/app/setup", label: "Setup", icon: "setup" } as const];

  return (
    <>
      <div className="flex-1">
        <Nav items={items} />
      </div>
      <div className="hidden items-center gap-3 border-t border-zinc-800/80 pt-4 md:flex">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-zinc-800 text-xs font-semibold uppercase text-zinc-200">
          {user.email.slice(0, 1)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13px] text-zinc-200" title={user.email}>
            {user.email}
          </span>
          <span className="text-xs text-zinc-500">{roleLabel[user.role]}</span>
        </div>
        <form action={logout}>
          <button
            type="submit"
            title="Sign out"
            className="grid size-8 place-items-center rounded-md text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <svg viewBox="0 0 16 16" aria-hidden className="size-4">
              <path
                d="M6.5 3H4a1 1 0 00-1 1v8a1 1 0 001 1h2.5M10.5 11l3-3-3-3M13.5 8H6.5"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
            <span className="sr-only">Sign out</span>
          </button>
        </form>
      </div>
      <form action={logout} className="md:hidden">
        <button type="submit" className="rounded-lg px-3 py-2 text-sm text-zinc-400 hover:text-zinc-100">
          Sign out
        </button>
      </form>
    </>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <aside className="flex shrink-0 items-center gap-4 overflow-x-auto border-b border-zinc-800/80 bg-zinc-950 px-4 py-3 md:sticky md:top-0 md:h-screen md:w-60 md:flex-col md:items-stretch md:gap-6 md:border-b-0 md:border-r md:px-3 md:py-5">
        <Link href="/app" className="flex items-center gap-2.5 px-2">
          <span className="grid size-7 place-items-center rounded-lg bg-zinc-50 text-sm font-bold text-zinc-950">M</span>
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-semibold text-zinc-50">Maestro</span>
            <span className="hidden text-[11px] text-zinc-500 md:block">Ads advisor</span>
          </span>
        </Link>
        <Suspense fallback={<div className="flex-1"><Nav items={baseNav} /></div>}>
          <SidebarBody />
        </Suspense>
      </aside>
      <main className="min-w-0 flex-1 px-5 py-8 md:px-10 md:py-10">
        <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8">{children}</div>
      </main>
    </div>
  );
}
