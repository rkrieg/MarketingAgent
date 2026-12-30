// Applies new migrations from ./drizzle, oldest first, all in one transaction. Railway runs this each time the app starts (railway.toml).
// `npm run db:migrate -- --dry-run` runs the pending ones and rolls back, to check them against a real database.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const folder = fileURLToPath(new URL("../drizzle", import.meta.url));
const journal = JSON.parse(readFileSync(`${folder}/meta/_journal.json`, "utf8"));
const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const db = drizzle(client);

const applied = async () => {
  const [table] = await client`select to_regclass('drizzle.__drizzle_migrations') as t`;
  if (!table.t) return 0;
  const [row] = await client`select count(*)::int as n from drizzle.__drizzle_migrations`;
  return row.n;
};

try {
  const before = await applied();
  const pending = journal.entries.slice(before).map((e) => e.tag);
  if (pending.length === 0) {
    console.log(`Up to date (${before} applied).`);
  } else if (process.argv.includes("--dry-run")) {
    const rollback = new Error("dry run");
    await db
      .transaction(async (tx) => {
        await migrate(tx, { migrationsFolder: folder });
        throw rollback;
      })
      .catch((error) => {
        if (error !== rollback) throw error;
      });
    console.log(`Dry run: ${pending.join(", ")} ran cleanly and were rolled back. Nothing changed.`);
  } else {
    await migrate(db, { migrationsFolder: folder });
    console.log(`Applied: ${pending.join(", ")}.`);
  }
} catch (error) {
  console.error("Migration failed. Nothing was changed.", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}
