"use server";

import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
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
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN?.trim();
  if (railway) return `https://${railway}`;
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

async function setSession(email: string) {
  const jar = await cookies();
  jar.set(sessionCookie.name, await createSession(email), sessionCookie.options);
}

export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const user = await checkLogin(email, password);
  if (!user) redirect("/login?error=1");

  await setSession(user.email);
  redirect("/app");
}

export async function logout() {
  const jar = await cookies();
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
  const result = await removeUser(actor, userId);
  if ("error" in result) redirect("/app/team?error=remove");
  redirect("/app/team");
}

export async function revokeInvite(formData: FormData) {
  const jar = await cookies();
  const { readSession } = await import("@/lib/auth");
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  const actor = email ? await findUser(email) : null;
  if (!actor) redirect("/login");

  const inviteId = String(formData.get("inviteId") ?? "");
  const result = await cancelInvite(actor, inviteId);
  if ("error" in result) redirect("/app/team?error=remove");
  redirect("/app/team");
}

export async function join(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) redirect(`/invite/${token}?error=short`);

  const user = await acceptInvite(token, password);
  if (!user) redirect(`/invite/${token}?error=used`);

  await setSession(user.email);
  redirect("/app");
}

// Always says the same thing, so the page never tells anyone whether an email has an account.
export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (email) {
    const reset = await createPasswordReset(email);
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
  redirect("/app");
}
