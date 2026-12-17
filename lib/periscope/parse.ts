// One sheet row is one ad on one day. Spend, leads, and revenue are summed.
// The rate columns are re-weighted by their own denominator, never averaged row by row.

export type PeriscopeRow = {
  date: string;
  campaignId: string | null;
  campaign: string;
  adSetId: string | null;
  adSetName: string;
  adId: string | null;
  adName: string;
  spend: number;
  leads: number;
  revenue: number;
  rates: Record<FunnelKey, number | null>;
};

export type FunnelKey =
  | "referralRate"
  | "blindEligible"
  | "blindReferral"
  | "refConnected"
  | "refMs";

// referral_rate and % blind eligible are per lead. The other three are filled only when
// a row has referrals, so their denominator is referrals (leads x referral_rate).
export const funnelRates: {
  key: FunnelKey;
  header: string;
  label: string;
  weight: (row: PeriscopeRow) => number;
}[] = [
  { key: "referralRate", header: "referral_rate", label: "Referral rate", weight: (r) => r.leads },
  { key: "blindEligible", header: "% blind eligible", label: "% blind eligible", weight: (r) => r.leads },
  { key: "blindReferral", header: "% blind referral", label: "% blind referral", weight: referrals },
  { key: "refConnected", header: "ref > connected", label: "Ref > connected", weight: referrals },
  { key: "refMs", header: "ref > ms", label: "Ref > MS", weight: referrals },
];

function referrals(row: PeriscopeRow) {
  return row.leads * (row.rates.referralRate ?? 0);
}

const columns = {
  date: "date",
  campaignId: "campaign_id",
  campaign: "campaign",
  adSetId: "adset_id",
  adSetName: "adset_name",
  adId: "ad_id",
  adName: "ad_name",
  leads: "leads",
  spend: "spend",
  revenue: "revenue",
} as const;

const required = ["date", "leads", "spend", "revenue"] as const;

type Cell = string | number | boolean | null | undefined;

function normalizeHeader(value: Cell) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function text(value: Cell) {
  return String(value ?? "").trim();
}

function id(value: Cell) {
  const out = text(value);
  return out ? out : null;
}

export function parseNumber(value: Cell): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = text(value);
  if (!raw) return null;
  const percent = raw.endsWith("%");
  const parsed = Number(raw.replace(/[$,%\s]/g, ""));
  if (!Number.isFinite(parsed)) return null;
  return percent ? parsed / 100 : parsed;
}

// Sheets can hand back 2026-12-17, 12/17/2026, or a serial day number.
export function parseDate(value: Cell): string | null {
  if (typeof value === "number") {
    const ms = Date.UTC(1899, 11, 30) + Math.round(value) * 86_400_000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const raw = text(value);
  let match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (match) return `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`;
  return null;
}

export function parsePeriscope(values: Cell[][]) {
  const [header, ...body] = values;
  if (!header) throw new Error("Periscope tab is empty");

  const names = header.map(normalizeHeader);
  const at = (name: string) => names.indexOf(name);

  const missing = required.filter((key) => at(columns[key]) < 0);
  if (missing.length > 0) {
    throw new Error(
      `Periscope tab is missing columns: ${missing.map((key) => columns[key]).join(", ")}. Found: ${names.join(", ")}`,
    );
  }

  const index = Object.fromEntries(
    Object.entries(columns).map(([key, name]) => [key, at(name)]),
  ) as Record<keyof typeof columns, number>;
  const rateIndex = Object.fromEntries(funnelRates.map((rate) => [rate.key, at(rate.header)])) as Record<
    FunnelKey,
    number
  >;

  const get = (row: Cell[], i: number) => (i >= 0 ? row[i] : undefined);
  const rows: PeriscopeRow[] = [];
  let skipped = 0;

  for (const row of body) {
    const date = parseDate(get(row, index.date));
    if (!date) {
      if (row.some((cell) => text(cell))) skipped += 1;
      continue;
    }

    const rates = {} as Record<FunnelKey, number | null>;
    for (const rate of funnelRates) rates[rate.key] = parseNumber(get(row, rateIndex[rate.key]));

    rows.push({
      date,
      campaignId: id(get(row, index.campaignId)),
      campaign: text(get(row, index.campaign)),
      adSetId: id(get(row, index.adSetId)),
      adSetName: text(get(row, index.adSetName)),
      adId: id(get(row, index.adId)),
      adName: text(get(row, index.adName)),
      spend: parseNumber(get(row, index.spend)) ?? 0,
      leads: parseNumber(get(row, index.leads)) ?? 0,
      revenue: parseNumber(get(row, index.revenue)) ?? 0,
      rates,
    });
  }

  return {
    rows,
    skipped,
    funnelAvailable: funnelRates.filter((rate) => rateIndex[rate.key] >= 0).map((rate) => rate.key),
  };
}

export type PeriscopeData = ReturnType<typeof parsePeriscope>;
