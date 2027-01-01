import { and, desc, eq, lt, gte, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { getDb } from "@/lib/db";
import { activity } from "@/lib/db/schema";

// The activity log: what people do in Maestro, from the app, Claude, the extension and Slack.
// Saving happens after the response, and a failure is only logged, so it never slows or breaks what the person did.

export const activityActions = {
  page_viewed: "Opened a page",
  sign_in: "Signed in",
  sign_in_failed: "Sign-in failed",
  sign_out: "Signed out",
  invite_sent: "Invited someone",
  invite_accepted: "Joined from an invite",
  invite_revoked: "Cancelled an invite",
  person_removed: "Removed someone",
  reset_requested: "Asked for a password reset",
  password_reset: "Reset their password",
  key_created: "Made a personal key",
  key_removed: "Removed a personal key",
  call_rated: "Rated a call",
  rating_removed: "Took back a rating",
  told_maestro: "Told Maestro something",
  clash_settled: "Picked between lessons",
  lesson_added: "Added a lesson",
  lesson_edited: "Edited a lesson",
  lesson_removed: "Removed a lesson",
  learn_from_changed: "Changed who Maestro learns from",
  meta_changes_read: "Read Meta changes now",
  rules_changed: "Changed the rules",
  claude_connected: "Connected Claude",
  claude_tool: "Used Maestro in Claude",
  extension_loaded: "Loaded calls in Ads Manager",
} as const;

export type ActivityAction = keyof typeof activityActions;
export type ActivitySource = "web" | "claude" | "extension" | "slack";
export const activitySources: ActivitySource[] = ["web", "claude", "extension", "slack"];

type Headerish = Pick<Headers, "get"> | null | undefined;

export type ActivityInput = {
  action: ActivityAction;
  source: ActivitySource;
  user?: { id: string; email: string } | null;
  // For someone without a Maestro account: the email typed at a failed sign-in, a Slack name.
  email?: string | null;
  target?: string | null;
  detail?: Record<string, unknown> | null;
  client?: Record<string, unknown> | null;
};

// Request headers worth keeping. Never cookies or Authorization.
const KEEP = [
  "user-agent",
  "accept-language",
  "referer",
  "origin",
  "host",
  "x-forwarded-host",
  "x-forwarded-for",
  "x-real-ip",
  "sec-ch-ua",
  "sec-ch-ua-platform",
  "sec-ch-ua-mobile",
  "sec-fetch-site",
  "dnt",
  "x-railway-request-id",
  "x-railway-edge",
  "mcp-protocol-version",
];

const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max)}…` : value);

/** The person's address as Railway's edge saw it. Railway replaces any copy the caller sends. */
export function clientIp(h: Headerish) {
  const real = h?.get("x-real-ip")?.trim();
  if (real) return real;
  return h?.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}

const version = (ua: string, pattern: RegExp) => ua.match(pattern)?.[1]?.split(".")[0];

/** Browser, system and kind of device from a User-Agent. The full string is kept too. */
export function readAgent(ua: string | null | undefined) {
  if (!ua) return { browser: null, os: null, device: null };
  const named = (name: string, pattern: RegExp) => {
    const v = version(ua, pattern);
    return v ? `${name} ${v}` : name;
  };

  let browser: string;
  if (/Slackbot/i.test(ua)) browser = "Slack";
  else if (/claude/i.test(ua)) browser = named("Claude", /claude[\w-]*\/([\d.]+)/i);
  else if (/Edg(e|A|iOS)?\//.test(ua)) browser = named("Edge", /Edg(?:e|A|iOS)?\/([\d.]+)/);
  else if (/OPR\//.test(ua)) browser = named("Opera", /OPR\/([\d.]+)/);
  else if (/SamsungBrowser\//.test(ua)) browser = named("Samsung Internet", /SamsungBrowser\/([\d.]+)/);
  else if (/Firefox\/|FxiOS\//.test(ua)) browser = named("Firefox", /(?:Firefox|FxiOS)\/([\d.]+)/);
  else if (/Chrome\/|CriOS\//.test(ua)) browser = named("Chrome", /(?:Chrome|CriOS)\/([\d.]+)/);
  else if (/Safari\//.test(ua) && /Version\//.test(ua)) browser = named("Safari", /Version\/([\d.]+)/);
  else browser = clip(ua.split(/[\s/]/)[0] || "Unknown", 40);

  let os: string | null = null;
  if (/iPad/.test(ua)) os = "iPadOS";
  else if (/iPhone|iPod/.test(ua)) os = "iOS";
  else if (/Android/.test(ua)) os = named("Android", /Android ([\d.]+)/);
  else if (/Windows NT/.test(ua)) os = "Windows";
  else if (/CrOS/.test(ua)) os = "ChromeOS";
  else if (/Mac OS X|Macintosh/.test(ua)) os = "macOS";
  else if (/Linux/.test(ua)) os = "Linux";

  const isBrowser = /Mozilla\//.test(ua);
  let device = "app";
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = "tablet";
  else if (/Mobi|iPhone|iPod/.test(ua)) device = "phone";
  else if (isBrowser) device = "computer";

  return { browser, os, device };
}

function fromRequest(h: Headerish) {
  const kept: Record<string, string> = {};
  for (const name of KEEP) {
    const value = h?.get(name);
    if (value) kept[name] = clip(value, 500);
  }
  const userAgent = h?.get("user-agent") ?? null;
  return { ip: clientIp(h), userAgent: userAgent ? clip(userAgent, 1000) : null, ...readAgent(userAgent), headers: kept };
}

/** Saves one entry after the response goes out. `h` is the request's headers. */
export function logActivity(input: ActivityInput, h: Headerish) {
  const row = {
    userId: input.user?.id ?? null,
    email: input.user?.email ?? input.email ?? null,
    action: input.action,
    source: input.source,
    target: input.target ? clip(input.target, 500) : null,
    detail: input.detail ?? null,
    client: input.client ?? null,
    ...fromRequest(h),
  };
  const save = async () => {
    try {
      await getDb().insert(activity).values(row);
    } catch (error) {
      console.error("activity log failed", error);
    }
  };
  try {
    after(save);
  } catch {
    // Outside a request (scripts): save now.
    void save();
  }
}

/** From a server action or page in the app. */
export async function logWeb(input: Omit<ActivityInput, "source">) {
  logActivity({ ...input, source: "web" }, await headers());
}

/** Long text shortened for the log. The full words are kept where they belong (feedback, guidance). */
export function shorten(value: unknown, max = 300): unknown {
  if (typeof value === "string") return clip(value, max);
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => shorten(v, max));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).slice(0, 30).map(([k, v]) => [k, shorten(v, max)]));
  }
  return value;
}

export const KEEP_DAYS = 365;

/** Deletes entries older than a year. Run by the morning job. */
export async function pruneActivity() {
  const rows = await getDb()
    .delete(activity)
    .where(lt(activity.at, sql`now() - make_interval(days => ${KEEP_DAYS})`))
    .returning({ id: activity.id });
  return rows.length;
}

export type ActivityRow = typeof activity.$inferSelect;

export type ActivityFilter = {
  email?: string | null;
  action?: string | null;
  source?: string | null;
  sinceDays?: number | null;
  before?: Date | null;
  limit?: number;
};

export async function listActivity(filter: ActivityFilter): Promise<ActivityRow[]> {
  const where = [
    filter.email ? eq(activity.email, filter.email) : undefined,
    filter.action ? eq(activity.action, filter.action) : undefined,
    filter.source ? eq(activity.source, filter.source) : undefined,
    filter.sinceDays ? gte(activity.at, sql`now() - make_interval(days => ${filter.sinceDays})`) : undefined,
    filter.before ? lt(activity.at, filter.before) : undefined,
  ].filter(Boolean);
  return getDb()
    .select()
    .from(activity)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(activity.at))
    .limit(filter.limit ?? 100);
}

/** Everyone who shows up in the log, for the filter. */
export async function activityPeople(): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ email: activity.email })
    .from(activity)
    .where(sql`${activity.email} is not null`)
    .orderBy(activity.email);
  return rows.map((r) => r.email!).filter(Boolean);
}
