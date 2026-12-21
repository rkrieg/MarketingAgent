import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { invites, users } from "@/lib/db/schema";
import { hashPassword, verifyPassword } from "@/lib/passwords";

export type Role = "super_admin" | "admin" | "member";

const roleRank: Record<Role, number> = {
  member: 1,
  admin: 2,
  super_admin: 3,
};

export async function findUser(email: string) {
  const [user] = await getDb()
    .select()
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  return user ?? null;
}

export async function findUserById(id: string) {
  const [user] = await getDb().select().from(users).where(eq(users.id, id)).limit(1);
  return user ?? null;
}

export async function checkLogin(email: string, password: string) {
  const user = await findUser(email);
  if (!user) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  return user;
}

export function rolesYouCanInvite(role: Role): Role[] {
  if (role === "super_admin") return ["super_admin", "admin", "member"];
  if (role === "admin") return ["member"];
  return [];
}

/** Strictly lower roles only. Same or higher stays. */
export function canRemoveUser(actor: { id: string; role: Role }, target: { id: string; role: Role }) {
  if (actor.id === target.id) return false;
  return roleRank[actor.role] > roleRank[target.role];
}

export function canEditRules(role: Role) {
  return roleRank[role] >= roleRank.admin;
}

export function canCancelInvite(actor: { role: Role }, invite: { role: Role }) {
  return rolesYouCanInvite(actor.role).includes(invite.role);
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

export async function removeUser(actor: { id: string; role: Role }, userId: string) {
  const target = await findUserById(userId);
  if (!target || !canRemoveUser(actor, target)) return { error: "forbidden" as const };
  await getDb()
    .update(invites)
    .set({ invitedBy: null })
    .where(eq(invites.invitedBy, target.id));
  await getDb().delete(users).where(eq(users.id, target.id));
  return { ok: true as const };
}

export async function cancelInvite(actor: { role: Role }, inviteId: string) {
  const [invite] = await getDb().select().from(invites).where(eq(invites.id, inviteId)).limit(1);
  if (!invite || invite.acceptedAt || !canCancelInvite(actor, invite)) {
    return { error: "forbidden" as const };
  }
  await getDb().delete(invites).where(eq(invites.id, invite.id));
  return { ok: true as const };
}
