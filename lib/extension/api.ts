import { after } from "next/server";
import { shorten, logActivity } from "@/lib/activity";
import { appUrl } from "@/lib/app-url";
import { loadBrief } from "@/lib/brief/load";
import { loadRules, ruleClientId } from "@/lib/brief/rule-store";
import { userForKey } from "@/lib/connector/keys";
import { callLine, feedbackForDay, findCall, removeVote, saveVote, voterLabel, type Voter } from "@/lib/learning/feedback";
import { tellMaestro, WORDS_MAX, type GuidanceResult } from "@/lib/learning/guidance";
import { learnSoon } from "@/lib/learning/learn";
import { canEditRules, type Role } from "@/lib/users";

// The Chrome extension's side of Maestro. The extension shows today's calls on the matching rows in Meta Ads Manager
// and sends 👍 / 👎 and the person's own words back. It reads Maestro's data only: nothing here touches Meta.
// The person comes from the same personal key the Claude connector uses (made on /app/claude).

export type ExtensionUser = { id: string; email: string; role: string };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
export const problem = (message: string, status = 400) => json({ error: message }, status);

/** The person behind "Authorization: Bearer <key>", or a 401 to send back. */
export async function extensionUser(request: Request): Promise<ExtensionUser | Response> {
  const key = (request.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!key) return problem("Add your Maestro key. Make one on the Claude page in Maestro.", 401);
  const user = await userForKey(key);
  if (!user) return problem("This Maestro key doesn't work. It may have been removed. Make a new one on the Claude page in Maestro.", 401);
  return user;
}

const voterFor = (user: ExtensionUser): Voter => ({ id: user.email, name: user.email, source: "extension" });

const appUrlFrom = (request: Request) => appUrl(request.headers);

// The extension says which version it is, so old installs can be spotted.
const extensionVersion = (request: Request) => request.headers.get("x-maestro-extension")?.slice(0, 20) ?? null;

const isUuid = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id);
const isMetaId = (id: unknown): id is string => typeof id === "string" && /^\d{5,25}$/.test(id);

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

/** Today's calls, keyed by the Meta ID of the campaign or ad set, with the person's own rating on each. */
export async function todayFor(user: ExtensionUser, request: Request) {
  const loaded = await loadBrief(undefined);
  if ("error" in loaded) return problem(loaded.error ?? "There is no brief yet.", 404);
  const { brief, calls, day, id, clientId } = loaded;
  const votes = await feedbackForDay(clientId, day);
  const campaignIds = new Set(brief.campaigns.map((c) => c.id));
  const appUrl = appUrlFrom(request);
  logActivity(
    { action: "extension_loaded", source: "extension", user, detail: { briefId: id, day, calls: calls.length, version: extensionVersion(request) } },
    request.headers,
  );

  return json({
    briefId: id,
    day,
    dataThrough: brief.asOf,
    status: brief.status,
    link: appUrl ? `${appUrl}/app?date=${day}` : null,
    me: { email: user.email, canTeach: canEditRules(user.role as Role) },
    calls: calls.map((call) => {
      const onCall = votes.filter((v) => v.targetId === call.targetId && v.verdict);
      const mine = onCall.find((v) => v.voter === user.email);
      return {
        id: call.targetId,
        level: campaignIds.has(call.targetId) ? "campaign" : "adset",
        name: call.name,
        line: callLine(call.name, call.rec.action, call.rec.budgetFrom, call.rec.budgetTo),
        action: call.rec.action,
        budgetFrom: call.rec.budgetFrom,
        budgetTo: call.rec.budgetTo,
        why: call.rec.reason,
        expect: call.rec.expect ?? null,
        firstDay: call.firstDay,
        // done, not_done, changed, off, or waiting (no later brief has checked yet)
        wasItDone: call.outcome.state,
        mine: mine ? { rating: mine.verdict, note: mine.note } : null,
        others: onCall
          .filter((v) => v.voter !== user.email)
          .map((v) => ({ by: voterLabel(v), rating: v.verdict, note: v.note })),
      };
    }),
  });
}

/** 👍 or 👎 on one call, with an optional note. A null rating takes the vote back. */
export async function rateFor(user: ExtensionUser, request: Request) {
  const body = await readBody(request);
  if (!body) return problem("Send JSON.");
  const { briefId, targetId, rating, note } = body;
  if (!isUuid(briefId) || !isMetaId(targetId)) return problem("That call can't be found any more.", 404);
  if (rating !== null && rating !== "up" && rating !== "down") return problem("Unknown rating.");
  if (note !== undefined && note !== null && (typeof note !== "string" || note.length > 2000)) return problem("Keep the note under 2,000 characters.");

  const call = await findCall(briefId, targetId);
  if (!call) return problem("That call can't be found any more.", 404);
  const voter = voterFor(user);
  if (rating === null) await removeVote(call, voter);
  else {
    await saveVote(call, voter, rating, typeof note === "string" ? note : null);
    after(() => learnSoon(call.clientId));
  }
  logActivity(
    {
      action: rating === null ? "rating_removed" : "call_rated",
      source: "extension",
      user,
      target: call.name,
      detail: { briefId, targetId, rating, note: typeof note === "string" ? shorten(note) : null, call: call.rec.action },
    },
    request.headers,
  );
  return json({ ok: true });
}

/**
 * The person's own words, read against the brief they're looking at, like the box on the brief in the app:
 * reactions to calls become 👍 / 👎, admins' guidance becomes lessons, anyone else's is saved as feedback.
 */
export async function tellFor(user: ExtensionUser, request: Request) {
  const body = await readBody(request);
  if (!body) return problem("Send JSON.");
  const words = typeof body.words === "string" ? body.words.trim() : "";
  if (!words) return problem("Write something first.");
  if (words.length > WORDS_MAX) return problem(`Keep it under ${WORDS_MAX.toLocaleString("en-US")} characters, or send it in parts.`);
  const briefId = isUuid(body.briefId) ? body.briefId : undefined;

  const clientId = await ruleClientId();
  if (!clientId) return problem("Maestro can be taught after the first daily brief.", 404);
  const canWriteLessons = canEditRules(user.role as Role);
  const row = await tellMaestro(clientId, user.email, words, await loadRules(clientId), {
    briefId,
    voter: voterFor(user),
    canWriteLessons,
    source: "extension",
  });
  const result = row.result as GuidanceResult | null;
  logActivity(
    {
      action: "told_maestro",
      source: "extension",
      user,
      target: "Ads Manager",
      detail: { briefId: briefId ?? null, guidanceId: row.id, words: shorten(words), callsRated: result?.calls?.length ?? 0, error: row.error ?? null },
    },
    request.headers,
  );
  if (!result) return problem("Your words are saved, but Maestro couldn't read them just now. Try again in a minute.", 502);
  // Ratings and feedback notes go through the usual learning step, a minute later.
  if (result.calls?.length || !canWriteLessons) after(() => learnSoon(clientId));

  const appUrl = appUrlFrom(request);
  return json({
    reply: result.reply,
    lessonsAdded: result.added,
    lessonsUpdated: result.updated,
    callsRated: (result.calls ?? []).map((c) => ({ call: c.call, rating: c.rating, note: c.note })),
    clashes: result.clashes.map((c) => c.text),
    ruleBlocks: result.ruleIdeas,
    lessonsPage: appUrl ? `${appUrl}/app/lessons` : null,
  });
}
