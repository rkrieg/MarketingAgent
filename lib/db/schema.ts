import {
  boolean,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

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
