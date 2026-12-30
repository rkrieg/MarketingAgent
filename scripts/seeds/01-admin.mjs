// The first super admin, from ADMIN_EMAIL and ADMIN_PASSWORD. Skipped when they are not set, or the person exists.
import { randomBytes, scryptSync } from "node:crypto";

export const name = "First super admin";

export default async function seed(sql) {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || !password) return "skipped: ADMIN_EMAIL and ADMIN_PASSWORD not set";

  const existing = await sql`select id from users where email = ${email}`;
  if (existing.length) return "already there";

  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  await sql`insert into users (email, password_hash, role) values (${email}, ${`${salt}:${hash}`}, 'super_admin')`;
  return `created ${email}`;
}
