"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkLogin, createSession, sessionCookie } from "@/lib/auth";

export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const ok = await checkLogin(email, password);
  if (!ok) redirect("/login?error=1");

  const jar = await cookies();
  jar.set(sessionCookie.name, await createSession(email), sessionCookie.options);
  redirect("/app");
}

export async function logout() {
  const jar = await cookies();
  jar.delete(sessionCookie.name);
  redirect("/");
}
