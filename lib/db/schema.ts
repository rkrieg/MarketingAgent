import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["super_admin", "admin", "member"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const invites = pgTable("invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  role: userRole("role").notNull(),
  token: text("token").notNull().unique(),
  invitedBy: uuid("invited_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
});

// A "forgot password" link. Only a hash of the link is kept, it works once, and it runs out after an hour.
export const passwordResets = pgTable(
  "password_resets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (table) => [index("password_resets_user_created").on(table.userId, table.createdAt)],
);

export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  metaAdAccountId: text("meta_ad_account_id").notNull(),
  periscopeSpreadsheetId: text("periscope_spreadsheet_id").notNull(),
  periscopeTabName: text("periscope_tab_name").notNull().default("Periscope Data"),
  // People whose budget and on/off changes in Meta teach Maestro, by the name Meta shows. Everyone else's changes are ignored.
  learnFrom: jsonb("learn_from").$type<string[]>().notNull().default([]),
  // When that list last changed, so the next learning run reads the chosen people's changes again.
  learnFromChangedAt: timestamp("learn_from_changed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const briefs = pgTable("briefs", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id")
    .notNull()
    .references(() => clients.id),
  ranAt: timestamp("ran_at", { withTimezone: true }).defaultNow().notNull(),
  payload: jsonb("payload").notNull(),
  notified: boolean("notified").notNull().default(false),
});

// Hidden from the UI. Budgets, kill conditions, and open items for the next run.
export const briefState = pgTable("brief_state", {
  clientId: uuid("client_id")
    .primaryKey()
    .references(() => clients.id),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// Budget rules set on /app/rules. One row per save: the newest is in force, the rest is the change log.
// changedBy is an email, not a reference, so the log outlives a removed person.
export const ruleChanges = pgTable("rule_changes", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id")
    .notNull()
    .references(() => clients.id),
  rules: jsonb("rules").notNull(),
  changedBy: text("changed_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});


export const feedbackVerdict = pgEnum("feedback_verdict", ["up", "down"]);

// A 👍 or 👎 on one call, from the app, Slack, or Claude. One per person per call per day: a new vote replaces the old one.
// The call is copied in, so the feedback still reads right after the brief is gone.
// A general note (said in Claude, not about one call) has no target, action, reason, or verdict. Its day is the day it was given.
// voter is an email for the app and Claude, and "slack:<user id>" for Slack.
export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id),
    day: text("day").notNull(),
    targetId: text("target_id"),
    targetName: text("target_name"),
    action: text("action"),
    budgetFrom: numeric("budget_from", { mode: "number" }),
    budgetTo: numeric("budget_to", { mode: "number" }),
    reason: text("reason"),
    verdict: feedbackVerdict("verdict"),
    note: text("note"),
    voter: text("voter").notNull(),
    voterName: text("voter_name").notNull(),
    source: text("source").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  // Postgres treats null targets as distinct, so general notes never collide.
  (table) => [uniqueIndex("feedback_one_vote").on(table.clientId, table.day, table.targetId, table.voter)],
);

// Standing guidance the morning brief follows. Maestro writes them from feedback, admins write or edit them too.
// A removed lesson stays as a row so Maestro does not learn it again.
export const lessons = pgTable("lessons", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id")
    .notNull()
    .references(() => clients.id),
  text: text("text").notNull(),
  source: text("source").notNull(),
  createdBy: text("created_by").notNull(),
  feedbackIds: jsonb("feedback_ids").$type<string[]>().notNull().default([]),
  // The Meta changes (meta_changes ids) a lesson was learned from.
  changeIds: jsonb("change_ids").$type<string[]>().notNull().default([]),
  // What a person told Maestro (guidance ids) that a lesson came from.
  guidanceIds: jsonb("guidance_ids").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  updatedBy: text("updated_by"),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  removedBy: text("removed_by"),
});

// A budget or on/off change someone made in Meta, read from the ad account's change history. Maestro never makes these.
// kind is raise, trim, on, or off. numbers is what the sheet showed that morning (data through the day before), worked out in code.
// Maestro learns only from changes made by the people in clients.learn_from.
export const metaChanges = pgTable(
  "meta_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id),
    eventTime: timestamp("event_time", { withTimezone: true }).notNull(),
    day: text("day").notNull(),
    actor: text("actor").notNull(),
    // The tool the change came through, like "Power Editor" or "ads MCP server".
    app: text("app"),
    objectId: text("object_id").notNull(),
    objectName: text("object_name").notNull(),
    level: text("level").notNull(),
    kind: text("kind").notNull(),
    budgetFrom: numeric("budget_from", { mode: "number" }),
    budgetTo: numeric("budget_to", { mode: "number" }),
    numbers: jsonb("numbers"),
    // When Maestro read it. Changes read after the last learning run are new to it.
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("meta_changes_once").on(table.clientId, table.objectId, table.eventTime, table.kind),
    index("meta_changes_client_day").on(table.clientId, table.day),
  ],
);

// Guidelines a person typed, pasted, or said to Maestro on the Lessons page, kept word for word.
// Maestro turns them into lessons, and checks new words against these, so it can say "on Dec 3 you said the opposite".
// result is what Maestro did with them: lessons added or updated, clashes for the person to settle, rule ideas.
export const guidance = pgTable(
  "guidance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id),
    words: text("words").notNull(),
    by: text("by").notNull(),
    // Where the words were told: "app" (Lessons page or the brief) or "claude" (the connector).
    source: text("source").notNull().default("app"),
    result: jsonb("result"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("guidance_client_created").on(table.clientId, table.createdAt)],
);

// A personal key for the Maestro connector in Claude. Only the SHA-256 of the key is stored; the key is shown once.
export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  keyHash: text("key_hash").notNull().unique(),
  // The first characters, so people can tell their keys apart.
  hint: text("hint").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

// One row per learning run, a minute after feedback or before the morning brief.
// A row with no finishedAt is the run in progress: only one per client at a time.
// The brief lists what was learned and the rule ideas from the runs since the last brief.
export const learnRuns = pgTable(
  "learn_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id),
    trigger: text("trigger").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    // Whether Claude was asked. False when there was nothing new.
    asked: boolean("asked").notNull().default(false),
    learned: jsonb("learned").$type<string[]>().notNull().default([]),
    ruleIdeas: jsonb("rule_ideas").$type<string[]>().notNull().default([]),
    error: text("error"),
  },
  (table) => [
    uniqueIndex("learn_runs_one_running").on(table.clientId).where(sql`${table.finishedAt} is null`),
    index("learn_runs_client_started").on(table.clientId, table.startedAt),
  ],
);

// Everything people do in Maestro, from the app, Claude, the extension and Slack, with where it came from.
// Kept a year (the morning run deletes older rows). Only super admins see it, on /app/activity.
// Never holds passwords, keys or cookies.
export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
    // Empty for people without a Maestro account (Slack clicks, failed sign-ins). The email stays when someone is removed.
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    email: text("email"),
    action: text("action").notNull(),
    // web, claude, extension or slack
    source: text("source").notNull(),
    // What it was about: a page, a call, a lesson, a person, a Claude tool.
    target: text("target"),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    browser: text("browser"),
    os: text("os"),
    device: text("device"),
    // What the browser reports about itself on page views: time zone, languages, screen size.
    client: jsonb("client").$type<Record<string, unknown>>(),
    // A few request headers (never cookies or Authorization).
    headers: jsonb("headers").$type<Record<string, string>>(),
  },
  (table) => [
    index("activity_at").on(table.at),
    index("activity_user_at").on(table.userId, table.at),
    index("activity_action_at").on(table.action, table.at),
  ],
);
