export const dash = "—";

export function money(value: number | null | undefined, cents = false) {
  if (value === null || value === undefined) return dash;
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  })}`;
}

export function shortDay(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function longDay(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// A real calendar day. Parsing alone would roll Feb 31 into March.
export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

// Ad set names carry the creative in brackets: "US_TopPerformers_18+_M/F_P - [LowballOffersV5]".
// Show that part first and keep the full name underneath so it still matches Ads Manager.
export function splitName(name: string) {
  const parts = [...name.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]).filter((part) => !part.includes("."));
  const title = parts.at(-1);
  if (!title) return { title: name, detail: null };
  return { title, detail: name };
}
