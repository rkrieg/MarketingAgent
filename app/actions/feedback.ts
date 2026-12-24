"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { currentUser } from "@/app/app/current-user";
import { ruleClientId } from "@/lib/brief/rule-store";
import { findCall, removeVote, saveVote, type Voter } from "@/lib/learning/feedback";
import { learnSoon } from "@/lib/learning/learn";
import { addLesson, editLesson, LESSON_MAX, removeLesson } from "@/lib/learning/lessons";
import { canEditRules } from "@/lib/users";

export type ActionResult = { ok: true } | { ok: false; message: string };

const signedOut = { ok: false, message: "You're signed out. Sign in and try again." } as const;

/** 👍 or 👎 on one call. `null` takes the vote back. A note only goes with 👎. */
export async function rateCall(
  briefId: string,
  targetId: string,
  verdict: "up" | "down" | null,
  note?: string | null,
): Promise<ActionResult> {
  const user = await currentUser();
  if (!user) return signedOut;
  if (verdict !== null && verdict !== "up" && verdict !== "down") return { ok: false, message: "Unknown rating." };
  if (typeof note === "string" && note.length > 2000) return { ok: false, message: "Keep the note under 2,000 characters." };

  const call = await findCall(String(briefId), String(targetId));
  if (!call) return { ok: false, message: "That call can't be found any more." };

  const voter: Voter = { id: user.email, name: user.email, source: "app" };
  if (verdict === null) await removeVote(call, voter);
  else await saveVote(call, voter, verdict, verdict === "down" ? note : null);
  if (verdict !== null) after(() => learnSoon(call.clientId));
  refresh();
  return { ok: true };
}

type Editor = { error: ActionResult & { ok: false } } | { email: string; clientId: string };

async function lessonEditor(): Promise<Editor> {
  const user = await currentUser();
  if (!user) return { error: signedOut };
  if (!canEditRules(user.role)) return { error: { ok: false, message: "Only admins can change lessons." } };
  const clientId = await ruleClientId();
  if (!clientId) return { error: { ok: false, message: "Lessons can be added after the first daily brief." } };
  return { email: user.email, clientId };
}

const isId = (id: unknown) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id);

const checkText = (text: unknown) => {
  const value = typeof text === "string" ? text.trim() : "";
  if (!value) return "Write the lesson first.";
  if (value.length > LESSON_MAX) return `Keep it under ${LESSON_MAX} characters.`;
  return null;
};

export async function createLesson(text: string): Promise<ActionResult> {
  const who = await lessonEditor();
  if ("error" in who) return who.error;
  const problem = checkText(text);
  if (problem) return { ok: false, message: problem };
  await addLesson(who.clientId, { text, source: "person", createdBy: who.email });
  refresh();
  return { ok: true };
}

export async function updateLesson(id: string, text: string): Promise<ActionResult> {
  const who = await lessonEditor();
  if ("error" in who) return who.error;
  const problem = checkText(text);
  if (problem) return { ok: false, message: problem };
  if (!isId(id)) return { ok: false, message: "That lesson can't be found." };
  const done = await editLesson(who.clientId, id, text, who.email);
  refresh();
  return done ? { ok: true } : { ok: false, message: "That lesson was removed by someone else." };
}

export async function deleteLesson(id: string): Promise<ActionResult> {
  const who = await lessonEditor();
  if ("error" in who) return who.error;
  if (!isId(id)) return { ok: false, message: "That lesson can't be found." };
  await removeLesson(who.clientId, id, who.email);
  refresh();
  return { ok: true };
}
