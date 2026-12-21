import type { Range } from "@/lib/brief/dates";
import { metaAccountPath, metaGet, metaGetAll } from "./client";

// Read-only snapshot of the account. Budgets, status, learning, disapprovals,
// hook rate, hold rate. Daily spend is read only to check the sheet kept up.

export type MetaAccount = { id: string; name: string | null; timezone: string; currency: string | null };

export type MetaCampaign = {
  id: string;
  name: string;
  status: string;
  dailyBudget: number | null;
  lifetimeBudget: number | null;
  createdTime: string | null;
  updatedTime: string | null;
};

export type MetaAdSet = MetaCampaign & {
  campaignId: string;
  learningStage: string | null;
  lastSignificantEdit: string | null; // ISO time
};

export type MetaAd = {
  id: string;
  name: string;
  adSetId: string;
  campaignId: string;
  status: string;
  createdTime: string | null;
  disapprovals: string[];
  issues: string[];
};

export type MetaVideo = { impressions: number; threeSecond: number; thruPlays: number };

export type MetaSnapshot = {
  campaigns: MetaCampaign[];
  adSets: MetaAdSet[];
  ads: MetaAd[];
  videoByAd: Record<string, MetaVideo & { adSetId: string }>;
  dailySpend: Record<string, number>;
};

type RawBudgetObject = {
  id: string;
  name: string;
  effective_status: string;
  daily_budget?: string;
  lifetime_budget?: string;
  created_time?: string;
  updated_time?: string;
};

type RawAdSet = RawBudgetObject & {
  campaign_id: string;
  learning_stage_info?: { status?: string; last_sig_edit_ts?: number };
};

type RawAd = {
  id: string;
  name: string;
  adset_id: string;
  campaign_id: string;
  effective_status: string;
  created_time?: string;
  ad_review_feedback?: { global?: Record<string, string> };
  issues_info?: { error_summary?: string; error_message?: string }[];
};

type RawAction = { action_type: string; value: string };

type RawAdInsight = {
  ad_id: string;
  adset_id: string;
  impressions?: string;
  actions?: RawAction[];
  video_thruplay_watched_actions?: RawAction[];
};

// Meta budgets are in cents. Zero means the budget lives somewhere else.
function budget(value?: string) {
  const cents = Number(value);
  return Number.isFinite(cents) && cents > 0 ? cents / 100 : null;
}

function actionValue(list: RawAction[] | undefined, type: string) {
  const hit = list?.find((action) => action.action_type === type);
  return hit ? Number(hit.value) || 0 : 0;
}

function timeRange(range: Range) {
  return JSON.stringify({ since: range.start, until: range.end });
}

function statusFilter(values: string[]) {
  return JSON.stringify([{ field: "effective_status", operator: "IN", value: values }]);
}

export async function readMetaAccount(): Promise<MetaAccount> {
  const account = await metaGet<{ id: string; name?: string; timezone_name?: string; currency?: string }>(
    metaAccountPath(),
    { fields: "name,timezone_name,currency" },
  );
  return {
    id: account.id.replace(/^act_/, ""),
    name: account.name ?? null,
    timezone: account.timezone_name || "America/Los_Angeles",
    currency: account.currency ?? null,
  };
}

export async function readMetaSnapshot(windows: { d7: Range; d14: Range }): Promise<MetaSnapshot> {
  const account = metaAccountPath();

  // One at a time. Sending these together trips Meta's call limit sooner.
  const campaigns = await metaGetAll<RawBudgetObject>(`${account}/campaigns`, {
    fields: "id,name,effective_status,daily_budget,lifetime_budget,created_time,updated_time",
    filtering: statusFilter(["ACTIVE", "IN_PROCESS", "WITH_ISSUES"]),
  });
  const adSets = await metaGetAll<RawAdSet>(`${account}/adsets`, {
    fields:
      "id,name,campaign_id,effective_status,daily_budget,lifetime_budget,created_time,updated_time,learning_stage_info",
    filtering: statusFilter(["ACTIVE", "IN_PROCESS", "WITH_ISSUES"]),
  });
  const ads = await metaGetAll<RawAd>(`${account}/ads`, {
    fields: "id,name,adset_id,campaign_id,effective_status,created_time,ad_review_feedback,issues_info",
    filtering: statusFilter(["ACTIVE", "IN_PROCESS", "WITH_ISSUES", "PENDING_REVIEW", "DISAPPROVED"]),
  });
  const adInsights = await metaGetAll<RawAdInsight>(`${account}/insights`, {
    level: "ad",
    time_range: timeRange(windows.d7),
    fields: "ad_id,adset_id,impressions,actions,video_thruplay_watched_actions",
  });
  const daily = await metaGetAll<{ date_start: string; spend?: string }>(`${account}/insights`, {
    time_range: timeRange(windows.d14),
    time_increment: "1",
    fields: "spend",
  });

  const toCampaign = (raw: RawBudgetObject): MetaCampaign => ({
    id: raw.id,
    name: raw.name,
    status: raw.effective_status,
    dailyBudget: budget(raw.daily_budget),
    lifetimeBudget: budget(raw.lifetime_budget),
    createdTime: raw.created_time ?? null,
    updatedTime: raw.updated_time ?? null,
  });

  const videoByAd: MetaSnapshot["videoByAd"] = {};
  for (const row of adInsights) {
    videoByAd[row.ad_id] = {
      adSetId: row.adset_id,
      impressions: Number(row.impressions) || 0,
      // 3-second plays are reported as the video_view action.
      threeSecond: actionValue(row.actions, "video_view"),
      thruPlays: actionValue(row.video_thruplay_watched_actions, "video_view"),
    };
  }

  const dailySpend: Record<string, number> = {};
  for (const row of daily) dailySpend[row.date_start] = Number(row.spend) || 0;

  return {
    campaigns: campaigns.map(toCampaign),
    adSets: adSets.map((raw) => {
      const ts = raw.learning_stage_info?.last_sig_edit_ts;
      return {
        ...toCampaign(raw),
        campaignId: raw.campaign_id,
        learningStage: raw.learning_stage_info?.status ?? null,
        lastSignificantEdit: ts ? new Date(ts * 1000).toISOString() : null,
      };
    }),
    ads: ads.map((raw) => ({
      id: raw.id,
      name: raw.name,
      adSetId: raw.adset_id,
      campaignId: raw.campaign_id,
      status: raw.effective_status,
      createdTime: raw.created_time ?? null,
      disapprovals: Object.keys(raw.ad_review_feedback?.global ?? {}),
      issues: (raw.issues_info ?? [])
        .map((issue) => issue.error_summary || issue.error_message || "")
        .filter(Boolean),
    })),
    videoByAd,
    dailySpend,
  };
}
