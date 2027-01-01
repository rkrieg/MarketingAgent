"use server";

import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { logWeb } from "@/lib/activity";
import { appUrl } from "@/lib/app-url";
import { getDb } from "@/lib/db";
import { invites, users } from "@/lib/db/schema";
import { createSession, sessionCookie } from "@/lib/auth";
import { sendInviteEmail, sendPasswordResetEmail } from "@/lib/mail";
import {
  acceptInvite,
  cancelInvite,
  checkLogin,
  createInvite,
  createPasswordReset,
  findUser,
  removeUser,
  resetPassword,
  rolesYouCanInvite,
  type Role,
} from "@/lib/users";

// Links in emails. A reset link must not follow a Host header someone sent, so the app's own address comes first.
async function appOrigin() {
  const configured = appUrl();
  if (configured) return configured;
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN?.trim();
  if (railway) return `https://${railway}`;
  return appUrl(await headers()) ?? "";
}

async function setSession(email: string) {
  const jar = await cookies();
  jar.set(sessionCookie.name, await createSession(email), sessionCookie.options);
}

export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const user = await checkLogin(email, password);
  if (!user) {
    await logWeb({ action: "sign_in_failed", email: email.trim().toLowerCase().slice(0, 200) || null });
    redirect("/login?error=1");
  }

  await setSession(user.email);
  await logWeb({ action: "sign_in", user });
  redirect("/app");
}

export async function logout() {
  const jar = await cookies();
  const { readSession } = await import("@/lib/auth");
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  const user = email ? await findUser(email) : null;
  if (user) await logWeb({ action: "sign_out", user });
  jar.delete(sessionCookie.name);
  redirect("/");
}

export async function invite(formData: FormData) {
  const jar = await cookies();
  const { readSession } = await import("@/lib/auth");
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  const actor = email ? await findUser(email) : null;
  if (!actor) redirect("/login");

  const allowed = rolesYouCanInvite(actor.role);
  const role = String(formData.get("role") ?? "") as Role;
  const inviteEmail = String(formData.get("email") ?? "");
  if (!allowed.includes(role)) redirect("/app/team?error=role");

  const result = await createInvite({
    email: inviteEmail,
    role,
    invitedBy: actor.id,
  });
  if ("error" in result) redirect("/app/team?error=exists");
  await logWeb({ action: "invite_sent", user: actor, target: inviteEmail.trim().toLowerCase(), detail: { role } });

  const link = `${await appOrigin()}/invite/${result.token}`;
  await sendInviteEmail(inviteEmail, link);
  redirect(`/app/team?invited=${result.token}`);
}

export async function removeTeamMember(formData: FormData) {
  const jar = await cookies();
  const { readSession } = await import("@/lib/auth");
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  const actor = email ? await findUser(email) : null;
  if (!actor) redirect("/login");

  const userId = String(formData.get("userId") ?? "");
  const [target] = /^[0-9a-f-]{36}$/i.test(userId)
    ? await getDb().select({ email: users.email, role: users.role }).from(users).where(eq(users.id, userId))
    : [];
  const result = await removeUser(actor, userId);
  if ("error" in result) redirect("/app/team?error=remove");
  await logWeb({ action: "person_removed", user: actor, target: target?.email ?? userId, detail: { role: target?.role ?? null } });
  redirect("/app/team");
}

export async function revokeInvite(formData: FormData) {
  const jar = await cookies();
  const { readSession } = await import("@/lib/auth");
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  const actor = email ? await findUser(email) : null;
  if (!actor) redirect("/login");

  const inviteId = String(formData.get("inviteId") ?? "");
  const [invited] = /^[0-9a-f-]{36}$/i.test(inviteId)
    ? await getDb().select({ email: invites.email }).from(invites).where(eq(invites.id, inviteId))
    : [];
  const result = await cancelInvite(actor, inviteId);
  if ("error" in result) redirect("/app/team?error=remove");
  await logWeb({ action: "invite_revoked", user: actor, target: invited?.email ?? inviteId });
  redirect("/app/team");
}

export async function join(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) redirect(`/invite/${token}?error=short`);

  const user = await acceptInvite(token, password);
  if (!user) redirect(`/invite/${token}?error=used`);

  await setSession(user.email);
  await logWeb({ action: "invite_accepted", user, detail: { role: user.role } });
  redirect("/app");
}

// Always says the same thing, so the page never tells anyone whether an email has an account.
export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (email) {
    const reset = await createPasswordReset(email);
    // Logged whether or not the email has an account. Only super admins see the log.
    await logWeb({ action: "reset_requested", email: email.toLowerCase().slice(0, 200), detail: { linkSent: Boolean(reset) } });
    if (reset) {
      const sent = await sendPasswordResetEmail(reset.email, `${await appOrigin()}/reset/${reset.token}`);
      if (!sent) console.error("Password reset email was not sent. Check RESEND_API_KEY and EMAIL_FROM.");
    }
  }
  redirect("/forgot?sent=1");
}

export async function setNewPassword(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) redirect(`/reset/${token}?error=short`);

  const user = await resetPassword(token, password);
  if (!user) redirect(`/reset/${token}?error=used`);

  await setSession(user.email);
  await logWeb({ action: "password_reset", user });
  redirect("/app");
}
