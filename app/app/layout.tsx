import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions/auth";
import { currentUser, roleLabel } from "./current-user";
import { ThemeToggle } from "@/app/theme-toggle";
import { Tooltip } from "@/app/tooltip";
import { Nav, type NavItem } from "./nav";
import { ActivityBeacon } from "./activity-beacon";

const baseNav: NavItem[] = [
  { href: "/app", label: "Brief", icon: "brief" },
  { href: "/app/history", label: "History", icon: "history" },
  { href: "/app/rules", label: "Rules", icon: "rules" },
  { href: "/app/lessons", label: "Lessons", icon: "lessons" },
  { href: "/app/claude", label: "Claude", icon: "claude" },
  { href: "/app/team", label: "Team", icon: "team" },
];

// Phones: logo, theme and sign out on one row, tabs on the next. Desktop: one column.
const navSlot = "order-last w-full md:order-2 md:w-auto md:flex-1";

async function SidebarBody() {
  const user = await currentUser();
  if (!user) redirect("/login");

  const items: NavItem[] =
    user.role === "super_admin"
      ? [...baseNav, { href: "/app/activity", label: "Activity", icon: "activity" }, { href: "/app/setup", label: "Setup", icon: "setup" }]
      : baseNav;

  return (
    <>
      <div className={navSlot}>
        <Nav items={items} />
      </div>
      <div className="hidden items-center gap-2 border-t border-line pt-4 md:order-4 md:flex">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-xs font-semibold uppercase text-body">
          {user.email.slice(0, 1)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm text-body" title={user.email}>
            {user.email}
          </span>
          <span className="text-xs text-subtle">{roleLabel[user.role]}</span>
        </div>
        <form action={logout}>
          <Tooltip label="Sign out" side="sidebar" align="end">
            <button
              type="submit"
              className="grid size-8 place-items-center rounded-lg text-subtle transition hover:bg-raised hover:text-fg"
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
          </Tooltip>
        </form>
      </div>
      <form action={logout} className="order-3 md:hidden">
        <button type="submit" className="h-10 rounded-lg px-2 text-sm text-muted hover:text-fg">
          Sign out
        </button>
      </form>
    </>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <aside className="glass relative z-30 m-2 flex shrink-0 flex-wrap items-center gap-2 rounded-2xl p-2 md:sticky md:top-4 md:m-4 md:mr-0 md:h-[calc(100vh-2rem)] md:w-64 md:flex-col md:flex-nowrap md:items-stretch md:gap-6 md:rounded-3xl md:p-4">
        <Link href="/app" className="mr-auto flex items-center gap-2 px-2 md:mr-0">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-sm font-bold text-on-primary">M</span>
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-fg">Maestro</span>
            <span className="hidden text-xs text-subtle md:block">Ads advisor</span>
          </span>
        </Link>
        <div className="order-2 flex items-center justify-between md:order-3 md:px-2">
          <span className="hidden text-sm text-muted md:block">Theme</span>
          <ThemeToggle tooltip="sidebar" />
        </div>
        <Suspense fallback={<div className={navSlot}><Nav items={baseNav} /></div>}>
          <SidebarBody />
        </Suspense>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
        <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8">{children}</div>
        <Suspense fallback={null}>
          <ActivityBeacon />
        </Suspense>
      </main>
    </div>
  );
}
