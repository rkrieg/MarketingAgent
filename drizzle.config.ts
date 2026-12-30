import { defineConfig } from "drizzle-kit";

// Change lib/db/schema.ts, then `npm run db:generate -- --name what_changed` writes a migration in ./drizzle.
// `npm run db:migrate` applies new ones. Railway runs it before every deploy.
export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
});
