import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { invites, passwordResets, users } from "@/lib/db/schema";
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

// "Forgot password" links. The link itself is only ever in the email; the database keeps its hash.
const RESET_MINUTES = 60;
const RESETS_PER_HOUR = 3;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const isResetToken = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);

/** A new reset link for this email, or null when there is no such person or they asked too often. */
export async function createPasswordReset(email: string) {
  const user = await findUser(email);
  if (!user) return null;

  const db = getDb();
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recent = await db
    .select({ id: passwordResets.id })
    .from(passwordResets)
    .where(and(eq(passwordResets.userId, user.id), gt(passwordResets.createdAt, hourAgo)));
  if (recent.length >= RESETS_PER_HOUR) return null;

  const token = randomBytes(32).toString("base64url");
  await db.insert(passwordResets).values({
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000),
  });
  return { email: user.email, token };
}

/** The email a reset link is for, while it is unused and in time. */
export async function findPasswordReset(token: string) {
  if (!isResetToken(token)) return null;
  const [row] = await getDb()
    .select({ email: users.email })
    .from(passwordResets)
    .innerJoin(users, eq(users.id, passwordResets.userId))
    .where(and(eq(passwordResets.tokenHash, hashToken(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

/** Uses the link once and sets the new password. Every other open link for that person stops working. */
export async function resetPassword(token: string, password: string) {
  if (!isResetToken(token)) return null;
  const db = getDb();
  const now = new Date();
  const [claimed] = await db
    .update(passwordResets)
    .set({ usedAt: now })
    .where(and(eq(passwordResets.tokenHash, hashToken(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, now)))
    .returning({ userId: passwordResets.userId });
  if (!claimed) return null;

  const [user] = await db.update(users).set({ passwordHash: hashPassword(password) }).where(eq(users.id, claimed.userId)).returning();
  await db
    .update(passwordResets)
    .set({ usedAt: now })
    .where(and(eq(passwordResets.userId, claimed.userId), isNull(passwordResets.usedAt)));
  return user ?? null;
}
