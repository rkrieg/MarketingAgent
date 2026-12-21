import {
  boolean,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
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

export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  metaAdAccountId: text("meta_ad_account_id").notNull(),
  periscopeSpreadsheetId: text("periscope_spreadsheet_id").notNull(),
  periscopeTabName: text("periscope_tab_name").notNull().default("Periscope Data"),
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
