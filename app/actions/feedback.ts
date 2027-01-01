"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { currentUser } from "@/app/app/current-user";
import { loadRules, ruleClientId } from "@/lib/brief/rule-store";
import { findCall, removeVote, saveVote, type Voter } from "@/lib/learning/feedback";
import { accountTimezone } from "@/lib/brief/store";
import { changeActors, setLearnFrom, syncMetaChanges } from "@/lib/learning/changes";
import { readPeriscope } from "@/lib/periscope/client";
import { settleClash, tellMaestro, WORDS_MAX, type GuidanceResult } from "@/lib/learning/guidance";
import { learnNow, learnSoon } from "@/lib/learning/learn";
import { addLesson, editLesson, LESSON_MAX, removeLesson } from "@/lib/learning/lessons";
import { canEditRules } from "@/lib/users";
import { shorten, logWeb } from "@/lib/activity";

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
  else await saveVote(call, voter, verdict, note);
  if (verdict !== null) after(() => learnSoon(call.clientId));
  await logWeb({
    action: verdict === null ? "rating_removed" : "call_rated",
    user,
    target: call.name,
    detail: { briefId, targetId, rating: verdict, note: note ? shorten(note) : null, call: call.rec.action },
  });
  refresh();
  return { ok: true };
}

type Editor = { error: ActionResult & { ok: false } } | { id: string; email: string; clientId: string };

async function lessonEditor(): Promise<Editor> {
  const user = await currentUser();
  if (!user) return { error: signedOut };
  if (!canEditRules(user.role)) return { error: { ok: false, message: "Only admins can change lessons." } };
  const clientId = await ruleClientId();
  if (!clientId) return { error: { ok: false, message: "Lessons can be added after the first daily brief." } };
  return { id: user.id, email: user.email, clientId };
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
  await logWeb({ action: "lesson_added", user: who, target: shorten(text.trim(), 200) as string });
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
  if (done) await logWeb({ action: "lesson_edited", user: who, target: shorten(text.trim(), 200) as string, detail: { lessonId: id } });
  refresh();
  return done ? { ok: true } : { ok: false, message: "That lesson was removed by someone else." };
}

export async function deleteLesson(id: string): Promise<ActionResult> {
  const who = await lessonEditor();
  if ("error" in who) return who.error;
  if (!isId(id)) return { ok: false, message: "That lesson can't be found." };
  await removeLesson(who.clientId, id, who.email);
  await logWeb({ action: "lesson_removed", user: who, target: id });
  refresh();
  return { ok: true };
}

/** Who Maestro learns from in Meta. Only names seen in the account's change history are kept. */
export async function saveLearnFrom(names: string[]): Promise<ActionResult> {
  const who = await lessonEditor();
  if ("error" in who) return who.error;
  if (!Array.isArray(names) || names.some((name) => typeof name !== "string")) return { ok: false, message: "Pick people from the list." };
  const known = new Set((await changeActors(who.clientId)).map((a) => a.actor));
  const picked = names.filter((name) => known.has(name));
  await setLearnFrom(who.clientId, picked);
  await logWeb({ action: "learn_from_changed", user: who, detail: { people: picked } });
  // Their changes are new to Maestro now. Learn from them in the background.
  if (picked.length > 0) {
    const clientId = who.clientId;
    after(async () => {
      const run = await learnNow(clientId, "people", { waitMs: 5 * 60_000 });
      if (run?.error) console.error("learning from Meta changes failed", run.error);
    });
  }
  refresh();
  return { ok: true };
}

export type TellResult = ActionResult & { reply?: string };

/** A person's guidelines in their own words. Saved as they are, then turned into lessons. */
export async function tellMaestroAction(words: string): Promise<TellResult> {
  const who = await lessonEditor();
  if ("error" in who) return who.error;
  const text = typeof words === "string" ? words.trim() : "";
  if (!text) return { ok: false, message: "Write or say something first." };
  if (text.length > WORDS_MAX) return { ok: false, message: `Keep it under ${WORDS_MAX.toLocaleString("en-US")} characters, or send it in parts.` };
  const row = await tellMaestro(who.clientId, who.email, text, await loadRules(who.clientId));
  await logWeb({ action: "told_maestro", user: who, target: "Lessons page", detail: { guidanceId: row.id, words: shorten(text), error: row.error ?? null } });
  refresh();
  if (row.error) return { ok: false, message: "Your words are saved, but Maestro couldn't read them just now. Try again in a minute." };
  return { ok: true, reply: (row.result as GuidanceResult | null)?.reply };
}

export async function settleClashAction(id: string, index: number, choice: "new" | "old"): Promise<ActionResult> {
  const who = await lessonEditor();
  if ("error" in who) return who.error;
  if (!isId(id) || !Number.isInteger(index) || index < 0 || (choice !== "new" && choice !== "old")) {
    return { ok: false, message: "That can't be found any more." };
  }
  const result = await settleClash(who.clientId, id, index, choice, who.email);
  if (result.ok) await logWeb({ action: "clash_settled", user: who, detail: { guidanceId: id, index, kept: choice } });
  refresh();
  return result;
}

/** Reads the change history from Meta now, instead of waiting for the morning brief. Read-only on Meta. */
export async function readChangesNow(): Promise<ActionResult & { added?: number }> {
  const who = await lessonEditor();
  if ("error" in who) return who.error;
  try {
    const [sheet, timezone] = await Promise.all([readPeriscope(), accountTimezone(who.clientId)]);
    const added = await syncMetaChanges(who.clientId, timezone ?? "America/Los_Angeles", sheet);
    await logWeb({ action: "meta_changes_read", user: who, detail: { added } });
    refresh();
    return { ok: true, added };
  } catch (error) {
    return { ok: false, message: `Couldn't read Meta or the sheet: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/**
 * What someone says about a brief, in their own words. Reactions to its calls are saved as 👍 / 👎 with a note.
 * Admins' general guidance becomes lessons; anyone else's is saved as a note for the learning step.
 */
export async function tellMaestroAboutBrief(briefId: string, words: string): Promise<TellResult> {
  const user = await currentUser();
  if (!user) return signedOut;
  if (!isId(briefId)) return { ok: false, message: "That brief can't be found any more." };
  const text = typeof words === "string" ? words.trim() : "";
  if (!text) return { ok: false, message: "Write or say something first." };
  if (text.length > WORDS_MAX) return { ok: false, message: `Keep it under ${WORDS_MAX.toLocaleString("en-US")} characters, or send it in parts.` };
  const clientId = await ruleClientId();
  if (!clientId) return { ok: false, message: "That brief can't be found any more." };

  const voter: Voter = { id: user.email, name: user.email, source: "app" };
  const row = await tellMaestro(clientId, user.email, text, await loadRules(clientId), {
    briefId,
    voter,
    canWriteLessons: canEditRules(user.role),
  });
  const result = row.result as GuidanceResult | null;
  await logWeb({
    action: "told_maestro",
    user,
    target: "Brief",
    detail: { briefId, guidanceId: row.id, words: shorten(text), callsRated: result?.calls?.length ?? 0, error: row.error ?? null },
  });
  // Ratings and notes feed the usual learning step, a minute later.
  if (result && (result.calls?.length || !canEditRules(user.role))) after(() => learnSoon(clientId));
  refresh();
  if (row.error) return { ok: false, message: "Your words are saved, but Maestro couldn't read them just now. Try again in a minute." };
  return { ok: true, reply: result?.reply };
}
