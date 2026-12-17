import { cache } from "react";
import { cookies } from "next/headers";
import { readSession, sessionCookie } from "@/lib/auth";
import { findUser } from "@/lib/users";

// One lookup per request, shared by the shell and the page.
export const currentUser = cache(async () => {
  const jar = await cookies();
  const email = await readSession(jar.get(sessionCookie.name)?.value);
  return email ? findUser(email) : null;
});

export const roleLabel = {
  super_admin: "Super admin",
  admin: "Admin",
  member: "Member",
} as const;
