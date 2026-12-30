// Runs every seed in scripts/seeds, in file name order. Each one checks before it writes, so running again is safe.
// `npm run db:seed` runs them all; `npm run db:seed -- admin` runs the ones whose file name contains "admin".
import { readdirSync } from "node:fs";
import postgres from "postgres";

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const only = process.argv[2];
const folder = new URL("./seeds/", import.meta.url);
const files = readdirSync(folder)
  .filter((file) => file.endsWith(".mjs") && (!only || file.includes(only)))
  .sort();
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

try {
  for (const file of files) {
    const seed = await import(new URL(file, folder).href);
    console.log(`${seed.name ?? file}: ${await seed.default(sql)}`);
  }
  if (files.length === 0) console.log("No seeds to run.");
} catch (error) {
  console.error("Seed failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
