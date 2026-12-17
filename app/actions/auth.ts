"use server";

import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, sessionCookie } from "@/lib/auth";
import { sendInviteEmail } from "@/lib/mail";
import {
  acceptInvite,
  cancelInvite,
  checkLogin,
  createInvite,
  findUser,
  removeUser,
  rolesYouCanInvite,
  type Role,
} from "@/lib/users";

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

  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") ?? "http";
  const link = `${proto}://${host}/invite/${result.token}`;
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
