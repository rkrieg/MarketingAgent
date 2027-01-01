"use server";

import { refresh } from "next/cache";
import { currentUser } from "@/app/app/current-user";
import { logWeb } from "@/lib/activity";
import { createKey, KEYS_PER_PERSON, listKeys, revokeKey } from "@/lib/connector/keys";

// Personal keys for the Maestro connector in Claude. Anyone signed in can make their own.

export type KeyResult = { ok: true; key: string } | { ok: false; message: string };

export async function makeConnectorKey(): Promise<KeyResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "You're signed out. Sign in and try again." };
  if ((await listKeys(user.id)).length >= KEYS_PER_PERSON) {
    return { ok: false, message: `You have ${KEYS_PER_PERSON} keys. Remove one you don't use first.` };
  }
  const key = await createKey(user.id);
  await logWeb({ action: "key_created", user, target: `${key.slice(0, 12)}…` });
  refresh();
  return { ok: true, key };
}

export async function removeConnectorKey(id: string): Promise<{ ok: boolean; message?: string }> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "You're signed out. Sign in and try again." };
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, message: "That key can't be found." };
  await revokeKey(user.id, id);
  await logWeb({ action: "key_removed", user, target: id });
  refresh();
  return { ok: true };
}
