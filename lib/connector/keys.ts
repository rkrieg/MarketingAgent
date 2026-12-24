import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { apiKeys, users } from "@/lib/db/schema";

// Personal keys for the Maestro connector in Claude. A person pastes their key once when adding the connector,
// and Claude sends it as "Authorization: Bearer <key>" on every call. Only a hash is stored.

const PREFIX = "maestro_";
export const KEYS_PER_PERSON = 5;

const hash = (key: string) => createHash("sha256").update(key).digest("hex");

export type KeyRow = { id: string; hint: string; createdAt: Date; lastUsedAt: Date | null };

export async function listKeys(userId: string): Promise<KeyRow[]> {
  return getDb()
    .select({ id: apiKeys.id, hint: apiKeys.hint, createdAt: apiKeys.createdAt, lastUsedAt: apiKeys.lastUsedAt })
    .from(apiKeys)
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));
}

/** Makes a key and returns it. This is the only time the full key exists outside the person's Claude. */
export async function createKey(userId: string) {
  const key = `${PREFIX}${randomBytes(32).toString("base64url")}`;
  await getDb()
    .insert(apiKeys)
    .values({ userId, keyHash: hash(key), hint: `${key.slice(0, PREFIX.length + 4)}…` });
  return key;
}

export async function revokeKey(userId: string, id: string) {
  const rows = await getDb()
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id });
  return rows.length > 0;
}

/** The person a key belongs to, or null. A removed person's keys go with them (on delete cascade). */
export async function userForKey(key: string) {
  if (!key.startsWith(PREFIX) || key.length > 200) return null;
  const db = getDb();
  const [row] = await db
    .select({ keyId: apiKeys.id, lastUsedAt: apiKeys.lastUsedAt, id: users.id, email: users.email, role: users.role })
    .from(apiKeys)
    .innerJoin(users, eq(apiKeys.userId, users.id))
    .where(and(eq(apiKeys.keyHash, hash(key)), isNull(apiKeys.revokedAt)))
    .limit(1);
  if (!row) return null;
  // Once a minute is enough to show "last used".
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.keyId));
  }
  return { id: row.id, email: row.email, role: row.role };
}
