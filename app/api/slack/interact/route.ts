import { after } from "next/server";
import { logActivity, shorten } from "@/lib/activity";
import { appUrl } from "@/lib/app-url";
import { callLine as line, findCall, saveVote, type RatedCall, type Verdict, type Voter } from "@/lib/learning/feedback";
import { learnSoon } from "@/lib/learning/learn";
import {
  NOTE_ACTION,
  NOTE_BLOCK,
  NOTE_CALLBACK,
  openNoteBox,
  replyToClick,
  verifySlack,
  type NoteContext,
} from "@/lib/slack/interact";

// 👍 / 👎 clicks from the brief in Slack, and the "What's wrong?" box.
// Slack wants a 200 within three seconds, so saving happens after the reply.

type SlackUser = { id: string; name?: string; username?: string };
type Block = { block_id?: string; type: string; elements?: { text?: string }[] };
type Payload =
  | {
      type: "block_actions";
      user: SlackUser;
      trigger_id: string;
      response_url?: string;
      actions: { action_id: string; block_id: string; value?: string }[];
      message?: { blocks?: Block[] };
    }
  | {
      type: "view_submission";
      user: SlackUser;
      view: {
        callback_id: string;
        private_metadata: string;
        state: { values: Record<string, Record<string, { value?: string | null }>> };
      };
    }
  | { type: string };

const ok = () => new Response(null, { status: 200 });

const voterOf = (user: SlackUser): Voter => ({
  id: `slack:${user.id}`,
  name: user.name || user.username || user.id,
  source: "slack",
});

const callLine = (call: RatedCall) => line(call.name, call.rec.action, call.rec.budgetFrom, call.rec.budgetTo);

// The line above the buttons names the call. Read it from the message so the box opens without a database trip.
function lineAbove(blocks: Block[] | undefined, blockId: string) {
  const index = blocks?.findIndex((b) => b.block_id === blockId) ?? -1;
  const text = index > 0 ? blocks![index - 1].elements?.[0]?.text : undefined;
  return text ? text.replace(/^\*\d+\.\*\s*/, "").replaceAll("*", "") : "this call";
}

const appUrlFrom = (request: Request) => appUrl(request.headers);

async function record(
  briefId: string,
  targetId: string,
  voter: Voter,
  verdict: Verdict,
  note: string | null,
  responseUrl: string | undefined,
  thanks: (call: RatedCall) => string | null,
) {
  try {
    const call = await findCall(briefId, targetId);
    if (!call) {
      if (responseUrl) await replyToClick(responseUrl, "That call can't be found any more, so nothing was saved.");
      return;
    }
    await saveVote(call, voter, verdict, note);
    const text = thanks(call);
    if (responseUrl && text) await replyToClick(responseUrl, text).catch(() => {});
    await learnSoon(call.clientId);
  } catch (error) {
    console.error("slack feedback failed", error);
    if (responseUrl) await replyToClick(responseUrl, "Couldn't save that. Please rate the call in the app instead.").catch(() => {});
  }
}

export async function POST(request: Request) {
  const raw = await request.text();
  const signed = verifySlack(raw, request.headers.get("x-slack-request-timestamp"), request.headers.get("x-slack-signature"));
  if (!signed) return new Response("bad signature", { status: 401 });

  let payload: Payload;
  try {
    payload = JSON.parse(new URLSearchParams(raw).get("payload") ?? "");
  } catch {
    return new Response("bad payload", { status: 400 });
  }

  const appUrl = appUrlFrom(request);
  const inApp = appUrl ? ` <${appUrl}/app|Open the brief>` : "";

  if (payload.type === "block_actions" && "actions" in payload) {
    const action = payload.actions[0];
    if (!action || (action.action_id !== "feedback_up" && action.action_id !== "feedback_down")) return ok();
    const [briefId, targetId] = (action.value ?? "").split("|");
    if (!briefId || !targetId) return ok();
    const voter = voterOf(payload.user);
    const responseUrl = payload.response_url;
    logActivity(
      {
        action: "call_rated",
        source: "slack",
        target: lineAbove(payload.message?.blocks, action.block_id),
        detail: { slack: { id: payload.user.id, name: voter.name }, briefId, targetId, rating: action.action_id === "feedback_up" ? "up" : "down" },
      },
      request.headers,
    );

    if (action.action_id === "feedback_up") {
      after(() => record(briefId, targetId, voter, "up", null, responseUrl, (call) => `Saved 👍 for ${callLine(call)}. Thanks.`));
      return ok();
    }

    // Open the box first: the trigger stops working three seconds after the click.
    const context: NoteContext = { briefId, targetId, responseUrl: responseUrl ?? "" };
    const opened = await openNoteBox(payload.trigger_id, context, lineAbove(payload.message?.blocks, action.block_id));
    if (!opened.ok) console.error("slack note box did not open", opened.error);
    after(() =>
      record(briefId, targetId, voter, "down", null, responseUrl, (call) =>
        opened.ok ? null : `Saved 👎 for ${callLine(call)}. To say what's wrong, add a note in the app.${inApp}`,
      ),
    );
    return ok();
  }

  if (payload.type === "view_submission" && "view" in payload && payload.view.callback_id === NOTE_CALLBACK) {
    let context: NoteContext;
    try {
      context = JSON.parse(payload.view.private_metadata);
    } catch {
      return ok();
    }
    const note = payload.view.state.values[NOTE_BLOCK]?.[NOTE_ACTION]?.value ?? null;
    const voter = voterOf(payload.user);
    logActivity(
      {
        action: "call_rated",
        source: "slack",
        target: context.targetId,
        detail: { slack: { id: payload.user.id, name: voter.name }, briefId: context.briefId, targetId: context.targetId, rating: "down", note: note ? shorten(note) : null },
      },
      request.headers,
    );
    after(() =>
      record(context.briefId, context.targetId, voter, "down", note, context.responseUrl || undefined, (call) =>
        note?.trim()
          ? `Thanks. Your note on ${callLine(call)} is saved. Maestro learns from it in a minute or two.`
          : `Saved 👎 for ${callLine(call)}.`,
      ),
    );
    // An empty 200 closes the box.
    return ok();
  }

  return ok();
}
