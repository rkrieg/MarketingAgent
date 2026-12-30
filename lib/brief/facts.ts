import { funnelRates, type PeriscopeData, type PeriscopeRow } from "@/lib/periscope/parse";
import type { MetaAccount, MetaAd, MetaAdSet, MetaCampaign, MetaSnapshot } from "@/lib/meta/snapshot";
import { addDays, dayIn, daysBetween, inRange, type Range, type Windows } from "./dates";
import { outcomeState } from "./outcomes";
import type { Rules } from "./rules";
import type {
  AdSetRow,
  Blocker,
  Brief,
  BriefState,
  CampaignRow,
  Checks,
  CreativeRow,
  Kpi,
} from "./schema";

// Every number in the brief is computed here, in code. Claude only judges.

// Checks on the data itself. The budget rules are in ./rules and can be changed on /app/rules.
const sheetShort = { minDollars: 25, share: 0.03 };

const BBYS = /buy\s*before\s*you\s*sell|\bbbys\b/i;

export function isBbys(...names: (string | null | undefined)[]) {
  return names.some((name) => Boolean(name && BBYS.test(name)));
}

type Segment = "core" | "bbys";
type WindowKey = "7d" | "14d" | "8w";

const round = (value: number | null, digits = 2) =>
  value === null || !Number.isFinite(value) ? null : Math.round(value * 10 ** digits) / 10 ** digits;
const ratio = (a: number | null | undefined, b: number | null | undefined) =>
  a === null || a === undefined || !b ? null : a / b;

export const emptyKpi = (): Kpi => ({
  spend: null,
  leads: null,
  cpl: null,
  revenue: null,
  rpl: null,
  roas: null,
  funnel: [],
});

export function money(value: number | null | undefined) {
  if (value === null || value === undefined) return "n/a";
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

function day(timezone: string, iso: string | null) {
  if (!iso) return null;
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : dayIn(timezone, at);
}

// Also used by lib/learning/changes for the numbers on the day a person changed a budget.
export function kpi(rows: PeriscopeRow[], range: Range, revenueRange: Range, funnel: string[] | null): Kpi {
  let spend = 0;
  let leads = 0;
  let revenue = 0;
  let revenueSpend = 0;
  let revenueLeads = 0;

  for (const row of rows) {
    if (inRange(row.date, range)) {
      spend += row.spend;
      leads += row.leads;
    }
    if (inRange(row.date, revenueRange)) {
      revenue += row.revenue;
      revenueSpend += row.spend;
      revenueLeads += row.leads;
    }
  }

  return {
    spend: round(spend),
    leads,
    cpl: round(ratio(spend, leads)),
    revenue: round(revenue),
    rpl: round(ratio(revenue, revenueLeads)),
    roas: round(ratio(revenue, revenueSpend), 3),
    funnel: funnel
      ? funnelRates
          .filter((rate) => funnel.includes(rate.key))
          .map((rate) => {
            let top = 0;
            let bottom = 0;
            for (const row of rows) {
              if (!inRange(row.date, range)) continue;
              const value = row.rates[rate.key];
              const weight = rate.weight(row);
              if (value === null || weight <= 0) continue;
              top += value * weight;
              bottom += weight;
            }
            return { label: rate.label, value: round(ratio(top, bottom), 4) };
          })
      : [],
  };
}

/** Largest single-day share of a quantity inside a window. */
function topDayShare(rows: PeriscopeRow[], range: Range, pick: (row: PeriscopeRow) => number) {
  const byDay = new Map<string, number>();
  let total = 0;
  for (const row of rows) {
    if (!inRange(row.date, range)) continue;
    const value = pick(row);
    byDay.set(row.date, (byDay.get(row.date) ?? 0) + value);
    total += value;
  }
  if (total <= 0) return 0;
  return Math.max(...byDay.values()) / total;
}

/** Spent past the account CPL. A full CPL spent with zero leads counts as above. */
function cplAbove(unit: Kpi, account: Kpi) {
  if (!account.cpl) return false;
  if ((unit.leads ?? 0) === 0) return (unit.spend ?? 0) >= account.cpl;
  return (unit.cpl ?? 0) > account.cpl;
}

export type FactsInput = {
  windows: Windows;
  account: MetaAccount;
  periscope: PeriscopeData | null;
  meta: MetaSnapshot | null;
  previous: BriefState | null;
  sourceErrors: Blocker[];
  rules: Rules;
};

export type Facts = Omit<Brief, "bullets" | "notify" | "status" | "rules"> & {
  rules: Rules;
  nextBudgets: BriefState["budgets"];
};

export function buildFacts(input: FactsInput): Facts {
  const { windows: w, account, periscope, meta, previous, rules } = input;
  const tz = account.timezone;
  const rows = (periscope?.rows ?? []).filter((row) => row.date <= w.yesterday);
  const funnel = periscope?.funnelAvailable ?? [];

  const windowRanges: Record<WindowKey, [Range, Range]> = {
    "7d": [w.d7, w.d7Revenue],
    "14d": [w.d14, w.d14Revenue],
    "8w": [w.baseline, w.baselineRevenue],
  };

  // ---------- segments ----------
  const attributed = (row: PeriscopeRow) => Boolean(row.campaignId || row.campaign || row.adSetId);
  const segmentRows: Record<Segment | "allIn", PeriscopeRow[]> = {
    core: rows.filter((row) => attributed(row) && !isBbys(row.campaign, row.adSetName)),
    bbys: rows.filter((row) => isBbys(row.campaign, row.adSetName)),
    allIn: rows,
  };

  const accountKpi = {} as Record<Segment | "allIn", Record<WindowKey, Kpi>>;
  for (const segment of ["core", "bbys", "allIn"] as const) {
    accountKpi[segment] = {} as Record<WindowKey, Kpi>;
    for (const key of ["7d", "14d", "8w"] as const) {
      const [range, revenueRange] = windowRanges[key];
      accountKpi[segment][key] = periscope
        ? kpi(segmentRows[segment], range, revenueRange, funnel)
        : emptyKpi();
    }
  }

  const unitKpi = (unitRows: PeriscopeRow[], key: WindowKey) =>
    periscope ? kpi(unitRows, ...windowRanges[key], null) : emptyKpi();

  // ---------- index ----------
  const campaignKey = (row: PeriscopeRow) => row.campaignId ?? (row.campaign ? `name:${row.campaign}` : null);
  const adSetKey = (row: PeriscopeRow) => row.adSetId ?? (row.adSetName ? `name:${row.adSetName}` : null);

  const rowsByCampaign = new Map<string, PeriscopeRow[]>();
  const rowsByAdSet = new Map<string, PeriscopeRow[]>();
  const rowsByAd = new Map<string, PeriscopeRow[]>();
  const sheetCampaignOfAdSet = new Map<string, string>();
  const sheetName = new Map<string, string>();

  for (const row of rows) {
    const c = campaignKey(row);
    const a = adSetKey(row);
    if (c) {
      if (!rowsByCampaign.has(c)) rowsByCampaign.set(c, []);
      rowsByCampaign.get(c)!.push(row);
      if (row.campaign) sheetName.set(c, row.campaign);
    }
    if (a) {
      if (!rowsByAdSet.has(a)) rowsByAdSet.set(a, []);
      rowsByAdSet.get(a)!.push(row);
      if (c) sheetCampaignOfAdSet.set(a, c);
      if (row.adSetName) sheetName.set(a, row.adSetName);
    }
    if (row.adId) {
      if (!rowsByAd.has(row.adId)) rowsByAd.set(row.adId, []);
      rowsByAd.get(row.adId)!.push(row);
    }
  }

  const spentIn14 = (unitRows: PeriscopeRow[] | undefined) =>
    (unitRows ?? []).some((row) => row.spend > 0 && inRange(row.date, w.d14));

  // In play: on right now, or spent in the last 14 days. Old objects Meta still lists
  // as WITH_ISSUES but that never spend stay out of the brief and the state.
  const inPlay = <T extends MetaCampaign>(object: T, unitRows: PeriscopeRow[] | undefined) =>
    object.status === "ACTIVE" || spentIn14(unitRows);
  const playCampaigns = (meta?.campaigns ?? []).filter((c) => inPlay(c, rowsByCampaign.get(c.id)));
  const playAdSets = (meta?.adSets ?? []).filter((a) => inPlay(a, rowsByAdSet.get(a.id)));
  const metaCampaigns = new Map(playCampaigns.map((c) => [c.id, c]));
  const metaAdSets = new Map(playAdSets.map((a) => [a.id, a]));
  const allMetaCampaigns = new Map((meta?.campaigns ?? []).map((c) => [c.id, c]));
  const prevBudgets = new Map((previous?.budgets ?? []).map((b) => [b.id, b]));
  const rejectedAdSets = fullyRejectedAdSets(meta?.ads ?? []);

  // ---------- budget history ----------
  const lastChange = (object: MetaCampaign | MetaAdSet) => {
    const prev = prevBudgets.get(object.id);
    const changed =
      prev && (prev.dailyBudget !== object.dailyBudget || prev.lifetimeBudget !== object.lifetimeBudget);
    if (changed) {
      const updated = day(tz, object.updatedTime);
      return updated && previous && updated >= previous.ranOn ? updated : w.today;
    }
    if (prev) return prev.lastChangedOn;
    // First time we see it: Meta's last significant edit is the safest stand-in.
    const sig = "lastSignificantEdit" in object ? object.lastSignificantEdit : null;
    return day(tz, sig ?? object.updatedTime);
  };

  const checksFor = (
    unitRows: PeriscopeRow[],
    segment: Segment,
    d7: Kpi,
    d14: Kpi,
    object: MetaCampaign | MetaAdSet,
  ): Checks => {
    const acct7 = accountKpi[segment]["7d"];
    const acct14 = accountKpi[segment]["14d"];
    const lifetimeSpend = round(unitRows.reduce((sum, row) => sum + row.spend, 0)) ?? 0;
    const lifetimeLeads = unitRows.reduce((sum, row) => sum + row.leads, 0);
    const last = lastChange(object);
    const cooldownClear = !last || daysBetween(last, w.today) >= rules.cooldownDays;
    const roasVsAccount = round(ratio(d14.roas, acct14.roas), 3);
    const cooldown = `${rules.cooldownDays}-day cooldown`;
    const topDay = rules.topDayPct === 50 ? "half" : `${rules.topDayPct}% of`;

    const raiseCandidate = roasVsAccount !== null && roasVsAccount > 1;
    const raiseBlocked: string[] = [];
    if (lifetimeLeads < rules.raiseMinLeads) raiseBlocked.push(`under ${rules.raiseMinLeads} lifetime leads`);
    if (!cooldownClear) raiseBlocked.push(cooldown);
    if (topDayShare(unitRows, w.d14Revenue, (row) => row.revenue) > rules.topDayPct / 100) {
      raiseBlocked.push(`one day carries over ${topDay} the revenue`);
    }
    if (!object.dailyBudget) raiseBlocked.push("no daily budget here");
    if (rejectedAdSets.has(object.id)) raiseBlocked.push("every ad in it is rejected");
    if (segment === "bbys" && !rules.bbysRaises) raiseBlocked.push("Buy Before You Sell raises are on hold");

    const trimCandidate = cplAbove(d7, acct7) && cplAbove(d14, acct14);
    const trimBlocked: string[] = [];
    if (!cooldownClear) trimBlocked.push(cooldown);
    if (topDayShare(unitRows, w.d14, (row) => row.spend) > rules.topDayPct / 100) {
      trimBlocked.push(`one day carries over ${topDay} the spend`);
    }
    if (!object.dailyBudget) trimBlocked.push("no daily budget here");
    // Nothing delivers, so a budget change does nothing. The fix is the ads, already a critical blocker.
    if (rejectedAdSets.has(object.id)) trimBlocked.push("every ad in it is rejected");

    return {
      roasVsAccount,
      cplVsAccount7: round(ratio(d7.cpl, acct7.cpl), 3),
      cplVsAccount14: round(ratio(d14.cpl, acct14.cpl), 3),
      lifetimeSpend,
      lifetimeLeads,
      lastBudgetChange: last,
      cooldownClear,
      raiseCandidate,
      raiseEligible: raiseCandidate && raiseBlocked.length === 0,
      raiseBlockedBy: raiseCandidate ? raiseBlocked : [],
      trimCandidate,
      trimEligible: trimCandidate && trimBlocked.length === 0,
      trimBlockedBy: trimCandidate ? trimBlocked : [],
    };
  };

  // ---------- campaigns ----------
  const campaignIds = new Set<string>([...metaCampaigns.keys()]);
  for (const [key, unitRows] of rowsByCampaign) if (spentIn14(unitRows)) campaignIds.add(key);

  const campaigns: CampaignRow[] = [...campaignIds].map((id) => {
    const m = metaCampaigns.get(id);
    const unitRows = rowsByCampaign.get(id) ?? [];
    const name = m?.name ?? sheetName.get(id) ?? id;
    const bbys = isBbys(name);
    const d7 = unitKpi(unitRows, "7d");
    const d14 = unitKpi(unitRows, "14d");
    const isCbo = Boolean(m && (m.dailyBudget || m.lifetimeBudget));
    const active = m?.status === "ACTIVE";
    // A young CBO campaign is still on the kill ladder through its ad sets.
    const created = day(tz, m?.createdTime ?? null);
    const young = created !== null && daysBetween(created, w.today) < rules.newAdSetDays;
    return {
      id,
      name,
      bbys,
      status: m?.status ?? (meta ? "NOT_ACTIVE" : null),
      dailyBudget: m?.dailyBudget ?? null,
      lifetimeBudget: m?.lifetimeBudget ?? null,
      isCbo,
      d7,
      d14,
      roasVsAccount: round(ratio(d14.roas, accountKpi[bbys ? "bbys" : "core"]["14d"].roas), 3),
      checks:
        m && isCbo && active && !young && periscope
          ? checksFor(unitRows, bbys ? "bbys" : "core", d7, d14, m)
          : null,
      recommendation: null,
    };
  });
  campaigns.sort((a, b) => (b.d14.spend ?? 0) - (a.d14.spend ?? 0));

  // ---------- ad sets ----------
  const videoByAdSet = new Map<string, { impressions: number; threeSecond: number; thruPlays: number }>();
  for (const video of Object.values(meta?.videoByAd ?? {})) {
    const sum = videoByAdSet.get(video.adSetId) ?? { impressions: 0, threeSecond: 0, thruPlays: 0 };
    sum.impressions += video.impressions;
    sum.threeSecond += video.threeSecond;
    sum.thruPlays += video.thruPlays;
    videoByAdSet.set(video.adSetId, sum);
  }
  const hookHold = (video?: { impressions: number; threeSecond: number; thruPlays: number }) =>
    video && video.impressions > 0 && video.threeSecond > 0
      ? {
          hookRate: round(video.threeSecond / video.impressions, 4),
          holdRate: round(video.thruPlays / video.impressions, 4),
        }
      : { hookRate: null, holdRate: null };

  const adSetIds = new Set<string>([...metaAdSets.keys()]);
  for (const [key, unitRows] of rowsByAdSet) if (spentIn14(unitRows)) adSetIds.add(key);

  const adSets: AdSetRow[] = [...adSetIds].map((id) => {
    const m = metaAdSets.get(id);
    const unitRows = rowsByAdSet.get(id) ?? [];
    const campaignId = m?.campaignId ?? sheetCampaignOfAdSet.get(id) ?? "unknown";
    const campaign = allMetaCampaigns.get(campaignId);
    const name = m?.name ?? sheetName.get(id) ?? id;
    const bbys = isBbys(name, campaign?.name ?? sheetName.get(campaignId));
    const segment: Segment = bbys ? "bbys" : "core";
    const d7 = unitKpi(unitRows, "7d");
    const d14 = unitKpi(unitRows, "14d");
    const baseline = unitKpi(unitRows, "8w");
    const owner = m && (m.dailyBudget || m.lifetimeBudget) ? "adset" : "campaign";
    const active = m?.status === "ACTIVE";

    const firstSpend = unitRows.filter((row) => row.spend > 0).map((row) => row.date).sort()[0] ?? null;
    const started = day(tz, m?.createdTime ?? null) ?? firstSpend;
    const ageDays = started ? daysBetween(started, w.today) : null;
    const isNew = ageDays !== null && ageDays < rules.newAdSetDays;

    const lifetimeSpend = unitRows.reduce((sum, row) => sum + row.spend, 0);
    const lifetimeLeads = unitRows.reduce((sum, row) => sum + row.leads, 0);
    const accountCpl = accountKpi[segment]["14d"].cpl;
    // An ad set matures on its first lead. One that never had any can stay on the kill ladder at any age.
    const onLadder = isNew || (rules.killNeverLead && unitRows.length > 0 && lifetimeLeads === 0);
    let killGate: AdSetRow["killGate"] = null;
    if (onLadder && active && periscope) {
      if (lifetimeSpend >= rules.killNoLeadSpend && lifetimeLeads === 0) killGate = "gate1";
      else if (
        lifetimeSpend >= rules.killHighCplSpend &&
        accountCpl &&
        lifetimeSpend / Math.max(lifetimeLeads, 1) > rules.killHighCplMultiple * accountCpl
      ) {
        killGate = "gate2";
      }
    }

    return {
      id,
      name,
      campaignId,
      bbys,
      status: m?.status ?? (meta ? "NOT_ACTIVE" : null),
      learningStage: m?.learningStage ?? null,
      dailyBudget: m?.dailyBudget ?? null,
      lifetimeBudget: m?.lifetimeBudget ?? null,
      budgetOwner: owner,
      ageDays,
      isNew,
      killGate,
      gate2Cpl: onLadder && accountCpl ? round(rules.killHighCplMultiple * accountCpl) : null,
      d7,
      d14,
      baseline: { cpl: baseline.cpl, roas: baseline.roas },
      ...hookHold(videoByAdSet.get(id)),
      checks: m && owner === "adset" && active && !onLadder && periscope ? checksFor(unitRows, segment, d7, d14, m) : null,
      recommendation: null,
    };
  });
  adSets.sort((a, b) => (b.d14.spend ?? 0) - (a.d14.spend ?? 0));

  const campaignName = new Map(campaigns.map((c) => [c.id, c.name]));
  const groupOrder = [...new Set([...campaigns.map((c) => c.id), ...adSets.map((a) => a.campaignId)])];
  const groups = groupOrder
    .map((campaignId) => ({
      campaignId,
      campaignName: campaignName.get(campaignId) ?? sheetName.get(campaignId) ?? campaignId,
      adSets: adSets.filter((a) => a.campaignId === campaignId),
    }))
    .filter((group) => group.adSets.length > 0);

  // ---------- new creatives ----------
  const activeAdSetIds = new Set(playAdSets.map((a) => a.id));
  const adsInPlay = (meta?.ads ?? []).filter((ad) => activeAdSetIds.has(ad.adSetId));
  const since = addDays(w.today, -7);
  const newCreatives: CreativeRow[] = adsInPlay
    .map((ad) => ({ ad, createdOn: day(tz, ad.createdTime) }))
    .filter((item): item is { ad: MetaAd; createdOn: string } => Boolean(item.createdOn && item.createdOn >= since))
    .map(({ ad, createdOn }) => {
      const k = periscope ? kpi(rowsByAd.get(ad.id) ?? [], w.d7, w.d7Revenue, null) : emptyKpi();
      return {
        id: ad.id,
        name: ad.name,
        adSetId: ad.adSetId,
        adSetName: metaAdSets.get(ad.adSetId)?.name ?? null,
        status: ad.status,
        createdOn,
        spend: k.spend,
        leads: k.leads,
        cpl: k.cpl,
        ...hookHold(meta?.videoByAd[ad.id]),
        disapproval: ad.disapprovals.join(", ") || ad.issues.join(", ") || null,
      };
    })
    .sort((a, b) => b.createdOn.localeCompare(a.createdOn));

  // ---------- raise gates ----------
  const owners = [...campaigns.map((c) => c.checks), ...adSets.map((a) => a.checks)].filter(
    (c): c is Checks => c !== null,
  );
  const heldBy = new Map<string, number>();
  for (const check of owners) {
    for (const gate of check.raiseBlockedBy) heldBy.set(gate, (heldBy.get(gate) ?? 0) + 1);
  }

  // ---------- blockers from code ----------
  const blockers: Blocker[] = [...input.sourceErrors];
  blockers.push(...sheetBlockers(w, rows, periscope, meta));
  const metaInPlay = meta ? { ...meta, campaigns: playCampaigns, adSets: playAdSets } : null;
  if (metaInPlay) blockers.push(...metaBlockers(metaInPlay, adsInPlay));
  if (previous && metaInPlay) blockers.push(...stateBlockers(w, previous, metaInPlay));

  // ---------- next state budgets ----------
  const nextBudgets: BriefState["budgets"] = meta
    ? [
        ...playCampaigns.map((c) => ({ c, level: "campaign" as const })),
        ...playAdSets.map((c) => ({ c, level: "adset" as const })),
      ].map(({ c, level }) => ({
        id: c.id,
        level,
        name: c.name,
        status: c.status,
        dailyBudget: c.dailyBudget,
        lifetimeBudget: c.lifetimeBudget,
        lastChangedOn: lastChange(c),
      }))
    : (previous?.budgets ?? []);

  return {
    version: 1,
    account: { id: account.id, name: account.name, timezone: tz },
    asOf: w.yesterday,
    windows: {
      d7: w.d7,
      d14: w.d14,
      d7Revenue: w.d7Revenue,
      d14Revenue: w.d14Revenue,
      baseline: w.baseline,
      baselineRevenue: w.baselineRevenue,
    },
    accountKpis: periscope
      ? {
          rows: (["7d", "14d", "8w"] as const).flatMap((window) =>
            (["core", "bbys", "allIn"] as const).map((segment) => ({
              window,
              segment,
              kpi: accountKpi[segment][window],
            })),
          ),
        }
      : null,
    campaigns,
    adSetsAndCreatives: {
      groups,
      newCreatives,
      raiseGates: {
        candidates: owners.filter((c) => c.raiseCandidate).length,
        eligible: owners.filter((c) => c.raiseEligible).length,
        heldBy: [...heldBy].map(([gate, count]) => ({ gate, count })).sort((a, b) => b.count - a.count),
      },
    },
    blockers,
    rules,
    nextBudgets,
  };
}

function shortDate(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function sheetBlockers(
  w: Windows,
  rows: PeriscopeRow[],
  periscope: PeriscopeData | null,
  meta: MetaSnapshot | null,
): Blocker[] {
  if (!periscope) return [];
  const out: Blocker[] = [];

  const sheetDaily = new Map<string, number>();
  for (const row of rows) sheetDaily.set(row.date, (sheetDaily.get(row.date) ?? 0) + row.spend);
  const lastDay = [...sheetDaily].filter(([, spend]) => spend > 0).map(([d]) => d).sort().at(-1);

  if (!lastDay || lastDay < w.yesterday) {
    out.push({
      severity: "critical",
      text: `The sheet has no spend for ${shortDate(w.yesterday)}. Last day with spend is ${
        lastDay ? shortDate(lastDay) : "none"
      }. The feed did not refresh.`,
    });
  }

  if (meta) {
    const short: string[] = [];
    let yesterdayShort = false;
    for (let d = w.d14.start; d <= w.d14.end; d = addDays(d, 1)) {
      const metaSpend = meta.dailySpend[d] ?? 0;
      const sheetSpend = sheetDaily.get(d) ?? 0;
      const gap = metaSpend - sheetSpend;
      if (gap > Math.max(sheetShort.minDollars, metaSpend * sheetShort.share)) {
        short.push(`${shortDate(d)} (sheet ${money(sheetSpend)}, Meta ${money(metaSpend)})`);
        if (d === w.yesterday) yesterdayShort = true;
      }
    }
    if (short.length > 0) {
      out.push({
        severity: "warning",
        text: `Sheet spend is short of Meta on ${short.length} day${short.length > 1 ? "s" : ""}: ${short.join(
          "; ",
        )}.${yesterdayShort ? " Yesterday is not fully in, so 7d spend and leads read low." : ""}`,
      });
    }
  }

  if (periscope.skipped > 0) {
    out.push({ severity: "info", text: `${periscope.skipped} sheet rows had no readable date and were skipped.` });
  }

  return out;
}

function list(names: string[], max = 3) {
  const shown = names.slice(0, max).join("; ");
  return names.length > max ? `${shown} (+${names.length - max} more)` : shown;
}

/** Ad sets where every ad Meta lists is disapproved, so nothing can deliver. */
function fullyRejectedAdSets(ads: MetaAd[]) {
  const rejected = new Set(ads.map((ad) => ad.adSetId));
  for (const ad of ads) if (ad.status !== "DISAPPROVED") rejected.delete(ad.adSetId);
  return rejected;
}

function metaBlockers(meta: MetaSnapshot, adsInPlay: MetaAd[]): Blocker[] {
  const out: Blocker[] = [];
  const adSetName = new Map(meta.adSets.map((a) => [a.id, a.name]));

  const byReason = new Map<string, string[]>();
  for (const ad of adsInPlay.filter((a) => a.status === "DISAPPROVED")) {
    const reason = ad.disapprovals.join(", ") || "no reason given";
    if (!byReason.has(reason)) byReason.set(reason, []);
    byReason.get(reason)!.push(ad.name);
  }
  for (const [reason, names] of byReason) {
    out.push({
      severity: "warning",
      text: `${names.length} ad${names.length > 1 ? "s" : ""} disapproved for ${reason}: ${list([...new Set(names)])}.`,
    });
  }

  for (const id of fullyRejectedAdSets(adsInPlay)) {
    out.push({
      severity: "critical",
      text: `Ad set ${adSetName.get(id) ?? id} is on but every ad in it is disapproved, so nothing is delivering. Fix or replace the ads; a budget change does nothing until then.`,
    });
  }

  const withIssues = [
    ...meta.campaigns.filter((c) => c.status === "WITH_ISSUES").map((c) => `campaign ${c.name}`),
    ...meta.adSets.filter((a) => a.status === "WITH_ISSUES").map((a) => `ad set ${a.name}`),
    ...adsInPlay
      .filter((a) => a.status === "WITH_ISSUES")
      .map((a) => `ad ${a.name}${a.issues.length ? ` (${a.issues.join(", ")})` : ""}`),
  ];
  if (withIssues.length > 0) {
    out.push({ severity: "warning", text: `Meta flags issues on ${list(withIssues, 4)}.` });
  }

  const limited = meta.adSets.filter((a) => a.status === "ACTIVE" && a.learningStage === "FAIL");
  if (limited.length > 0) {
    out.push({
      severity: "info",
      text: `${limited.length} active ad set${limited.length > 1 ? "s are" : " is"} Learning Limited: ${list(
        limited.map((a) => a.name),
      )}.`,
    });
  }

  return out;
}

// Did yesterday's calls get made, and did anything move that no brief asked for?
function stateBlockers(w: Windows, previous: BriefState, meta: MetaSnapshot): Blocker[] {
  const out: Blocker[] = [];
  const current = new Map<string, MetaCampaign>([
    ...meta.campaigns.map((c) => [c.id, c] as const),
    ...meta.adSets.map((a) => [a.id, a] as const),
  ]);
  const prev = new Map(previous.budgets.map((b) => [b.id, b]));
  const recommended = new Set(previous.recommendations.map((r) => r.targetId));
  const sameDay = previous.asOf === w.yesterday;

  if (!sameDay) {
    for (const rec of previous.recommendations) {
      const now = current.get(rec.targetId);
      const call =
        rec.action === "kill"
          ? `turn off ${rec.name}`
          : `${rec.action} ${rec.name} ${money(rec.budgetFrom)} to ${money(rec.budgetTo)}`;
      const state = outcomeState(rec, { on: Boolean(now), dailyBudget: now?.dailyBudget ?? null });
      const kind = "followUp" as const;

      if (state === "done") out.push({ kind, severity: "info", text: `Made: ${call}.` });
      else if (state === "off") {
        out.push({ kind, severity: "info", text: `${rec.name} is no longer on, so the ${rec.action} did not apply.` });
      } else if (state === "not_done") {
        const still = rec.action === "kill" ? "It is still on." : `Budget is still ${money(now?.dailyBudget)}.`;
        out.push({ kind, severity: "warning", text: `Not made: ${call}. ${still}` });
      } else {
        out.push({
          kind,
          severity: "warning",
          text: `${rec.name} is at ${money(now?.dailyBudget)}. The last brief said ${money(rec.budgetTo)}.`,
        });
      }
    }
  }

  for (const [id, now] of current) {
    const before = prev.get(id);
    const level = meta.adSets.some((a) => a.id === id) ? "ad set" : "campaign";
    if (!before) {
      out.push({ severity: "warning", text: `New ${level} appeared with no brief behind it: ${now.name}.` });
      continue;
    }
    if (recommended.has(id)) continue;
    if (before.dailyBudget !== now.dailyBudget || before.lifetimeBudget !== now.lifetimeBudget) {
      const from = before.dailyBudget ?? before.lifetimeBudget;
      const to = now.dailyBudget ?? now.lifetimeBudget;
      out.push({
        severity: "warning",
        text: `${now.name} budget moved ${money(from)} to ${money(to)}. No brief recommended it.`,
      });
    }
  }

  for (const before of previous.budgets) {
    if (before.status !== "ACTIVE" || current.has(before.id) || recommended.has(before.id)) continue;
    out.push({ severity: "warning", text: `${before.name} is no longer on. No brief recommended it.` });
  }

  return out;
}
