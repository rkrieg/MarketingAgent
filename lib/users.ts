import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { invites, users } from "@/lib/db/schema";
import { hashPassword, verifyPassword } from "@/lib/passwords";

export type Role = "super_admin" | "admin" | "member";

export async function findUser(email: string) {
  const [user] = await getDb()
    .select()
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  return user ?? null;
}

export async function checkLogin(email: string, password: string) {
  const user = await findUser(email);
  if (!user) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  return user;
}

export function rolesYouCanInvite(role: Role): Role[] {
  if (role === "super_admin") return ["admin", "member"];
  if (role === "admin") return ["member"];
  return [];
}

export async function listTeam() {
  return getDb().select().from(users).orderBy(users.createdAt);
}

export async function listOpenInvites() {
  return getDb().select().from(invites).where(isNull(invites.acceptedAt)).orderBy(invites.createdAt);
}

export async function createInvite(input: { email: string; role: Role; invitedBy: string }) {
  const email = input.email.trim().toLowerCase();
  if (await findUser(email)) return { error: "That person already has an account." as const };

  const token = crypto.randomUUID().replaceAll("-", "");
  const existing = await getDb().select().from(invites).where(and(eq(invites.email, email), isNull(invites.acceptedAt)));
  if (existing[0]) {
    await getDb()
      .update(invites)
      .set({ token, role: input.role, invitedBy: input.invitedBy })
      .where(eq(invites.id, existing[0].id));
    return { token };
  }

  await getDb().insert(invites).values({
    email,
    role: input.role,
    token,
    invitedBy: input.invitedBy,
  });
  return { token };
}

export async function findOpenInvite(token: string) {
  const [invite] = await getDb()
    .select()
    .from(invites)
    .where(and(eq(invites.token, token), isNull(invites.acceptedAt)))
    .limit(1);
  return invite ?? null;
}

export async function acceptInvite(token: string, password: string) {
  const invite = await findOpenInvite(token);
  if (!invite) return null;
  if (await findUser(invite.email)) return null;

  const [user] = await getDb()
    .insert(users)
    .values({
      email: invite.email,
      passwordHash: hashPassword(password),
      role: invite.role,
    })
    .returning();

  await getDb().update(invites).set({ acceptedAt: new Date() }).where(eq(invites.id, invite.id));
  return user;
}
