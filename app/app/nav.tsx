"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const icons = {
  brief: "M3 3.5h10M3 8h10M3 12.5h6",
  history: "M8 4.75V8l2.25 1.5M14 8A6 6 0 112 8a6 6 0 0112 0z",
  rules: "M2.5 4.5h5M11.5 4.5h2M2.5 11.5h2M8.5 11.5h5M9.5 6.5a2 2 0 100-4 2 2 0 000 4zM6.5 13.5a2 2 0 100-4 2 2 0 000 4z",
  lessons: "M6 12.25h4M6.5 14.25h3M8 1.75a4.25 4.25 0 00-2.6 7.6c.5.4.85.95.85 1.55v.35h3.5v-.35c0-.6.35-1.15.85-1.55A4.25 4.25 0 008 1.75z",
  claude: "M2.75 4.25a1.5 1.5 0 011.5-1.5h7.5a1.5 1.5 0 011.5 1.5v5a1.5 1.5 0 01-1.5 1.5H7.5l-3 2.5v-2.5h-.25a1.5 1.5 0 01-1.5-1.5v-5z",
  team: "M6 7a2.25 2.25 0 100-4.5A2.25 2.25 0 006 7zM1.75 13c.4-2.2 2.1-3.5 4.25-3.5s3.85 1.3 4.25 3.5M11 7.25a1.9 1.9 0 100-3.75M12 9.75c1.25.4 2.05 1.5 2.25 3.25",
  setup: "M8 10a2 2 0 100-4 2 2 0 000 4zM8 1.75v1.5M8 12.75v1.5M14.25 8h-1.5M3.25 8h-1.5M12.4 3.6l-1.05 1.05M4.65 11.35L3.6 12.4M12.4 12.4l-1.05-1.05M4.65 4.65L3.6 3.6",
};

export type NavItem = { href: string; label: string; icon: keyof typeof icons };

export function Nav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <nav className="flex gap-1 md:flex-col">
      {items.map((item) => {
        const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition ${
              active ? "bg-raised font-medium text-fg" : "text-muted hover:bg-raised hover:text-fg"
            }`}
          >
            <svg viewBox="0 0 16 16" aria-hidden className="hidden size-4 shrink-0 sm:block">
              <path
                d={icons[item.icon]}
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
