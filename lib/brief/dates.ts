// Days are plain YYYY-MM-DD strings in the ad account's timezone.

export type Range = { start: string; end: string };

export function dayIn(timeZone: string, at: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

export function addDays(day: string, n: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`. */
export function daysBetween(from: string, to: string) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
  );
}

export function lastDays(end: string, days: number): Range {
  return { start: addDays(end, -(days - 1)), end };
}

export function inRange(day: string, range: Range) {
  return day >= range.start && day <= range.end;
}

export type Windows = ReturnType<typeof briefWindows>;

// Windows end yesterday. ROAS and RPL use the same length, ending two days earlier,
// because revenue under three days old is immature.
export function briefWindows(today: string) {
  const yesterday = addDays(today, -1);
  const revenueEnd = addDays(yesterday, -2);

  return {
    today,
    yesterday,
    d7: lastDays(yesterday, 7),
    d14: lastDays(yesterday, 14),
    d7Revenue: lastDays(revenueEnd, 7),
    d14Revenue: lastDays(revenueEnd, 14),
    baseline: lastDays(yesterday, 56),
    baselineRevenue: lastDays(revenueEnd, 56),
  };
}
