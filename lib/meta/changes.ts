import { metaAccountPath, metaGetAll } from "./client";

// The ad account's change history: who changed a budget or turned something on or off, and when.
// Read-only, like the rest of lib/meta. Maestro learns from these changes. It never makes them.

export type ChangeKind = "raise" | "trim" | "on" | "off";

export type MetaChange = {
  eventTime: string;
  actor: string;
  app: string | null;
  objectId: string;
  objectName: string;
  level: "campaign" | "adset";
  kind: ChangeKind;
  // Daily budgets in dollars. Null for on and off.
  budgetFrom: number | null;
  budgetTo: number | null;
};

type Activity = {
  event_type?: string;
  event_time?: string;
  object_id?: string;
  object_name?: string;
  object_type?: string;
  actor_name?: string;
  application_name?: string;
  extra_data?: string;
};

const BUDGET_EVENTS = new Set(["update_ad_set_budget", "update_campaign_budget"]);
const STATUS_EVENTS = new Set(["update_ad_set_run_status", "update_campaign_run_status"]);

// Meta's history still uses the old names: an ad set is a CAMPAIGN, a campaign is a CAMPAIGN_GROUP.
const LEVELS: Record<string, MetaChange["level"]> = { CAMPAIGN: "adset", CAMPAIGN_GROUP: "campaign" };

// "Pending Process" and review states are Meta moving things along, not a person's decision.
const OFF = new Set(["inactive", "paused", "deleted", "archived"]);

function parseExtra(raw: string | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

type Amount = { old_value?: unknown; new_value?: unknown; additional_value?: unknown };

/** A daily budget in dollars from one side of a budget change. Lifetime budgets are left out. */
function dailyDollars(side: unknown, key: "old_value" | "new_value") {
  if (!side || typeof side !== "object") return null;
  const amount = side as Amount;
  if (/lifetime/i.test(String(amount.additional_value ?? ""))) return null;
  const cents = Number(amount[key]);
  return Number.isFinite(cents) && cents > 0 ? cents / 100 : null;
}

export function toChange(activity: Activity): MetaChange | null {
  const type = activity.event_type ?? "";
  const level = LEVELS[activity.object_type ?? ""];
  if (!level || !activity.object_id || !activity.event_time || !activity.actor_name) return null;
  const extra = parseExtra(activity.extra_data);
  if (!extra) return null;

  const base = {
    eventTime: new Date(activity.event_time).toISOString(),
    actor: activity.actor_name,
    app: activity.application_name ?? null,
    objectId: activity.object_id,
    objectName: activity.object_name ?? activity.object_id,
    level,
  };

  if (BUDGET_EVENTS.has(type)) {
    const from = dailyDollars(extra.old_value, "old_value");
    const to = dailyDollars(extra.new_value, "new_value");
    if (from === null || to === null || from === to) return null;
    return { ...base, kind: to > from ? "raise" : "trim", budgetFrom: from, budgetTo: to };
  }

  if (STATUS_EVENTS.has(type)) {
    const from = String(extra.old_value ?? "").toLowerCase();
    const to = String(extra.new_value ?? "").toLowerCase();
    const kind = from === "active" && OFF.has(to) ? "off" : OFF.has(from) && to === "active" ? "on" : null;
    return kind ? { ...base, kind, budgetFrom: null, budgetTo: null } : null;
  }

  return null;
}

/** Budget and on/off changes made since `since`, oldest first. GET only. */
export async function readMetaChanges(since: Date) {
  const activities = await metaGetAll<Activity>(`${metaAccountPath()}/activities`, {
    fields: "event_type,event_time,object_id,object_name,object_type,actor_name,application_name,extra_data",
    since: String(Math.floor(since.getTime() / 1000)),
  });
  return activities
    .map(toChange)
    .filter((change): change is MetaChange => change !== null)
    .sort((a, b) => a.eventTime.localeCompare(b.eventTime));
}
