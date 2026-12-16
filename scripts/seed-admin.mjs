import { randomBytes, scryptSync } from "crypto";
import postgres from "postgres";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD ?? "";

if (!email || !password || !process.env.DATABASE_URL) {
  console.error("ADMIN_EMAIL, ADMIN_PASSWORD, and DATABASE_URL are required");
  process.exit(1);
}

const salt = randomBytes(16).toString("hex");
const hash = scryptSync(password, salt, 64).toString("hex");
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
const existing = await sql`select id from users where email = ${email}`;

if (existing.length) {
  console.log("exists");
} else {
  await sql`insert into users (email, password_hash, role) values (${email}, ${`${salt}:${hash}`}, 'super_admin')`;
  console.log("created");
}

await sql.end();
