import { createHmac, timingSafeEqual } from "node:crypto";

// Clicks on the 👍 / 👎 buttons. Slack posts them to /api/slack/interact.
// Docs: docs.slack.dev/authentication/verifying-requests-from-slack and /interactivity/handling-user-interaction.

const FIVE_MINUTES = 60 * 5;

/** True when the request was signed with our signing secret in the last five minutes. */
export function verifySlack(rawBody: string, timestamp: string | null, signature: string | null, now = Date.now()) {
  const secret = process.env.SLACK_SIGNING_SECRET?.trim();
  if (!secret || !timestamp || !signature) return false;
  const sent = Number(timestamp);
  if (!Number.isFinite(sent) || Math.abs(now / 1000 - sent) > FIVE_MINUTES) return false;
  const expected = `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${rawBody}`).digest("hex")}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Replies through the click's response_url. Only the person who clicked sees it. */
export async function replyToClick(responseUrl: string, text: string) {
  if (!responseUrl.startsWith("https://hooks.slack.com/")) return;
  await fetch(responseUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ response_type: "ephemeral", replace_original: false, text }),
  });
}

export const NOTE_CALLBACK = "feedback_note";
export const NOTE_BLOCK = "note";
export const NOTE_ACTION = "text";

export type NoteContext = { briefId: string; targetId: string; responseUrl: string };

/** Opens the "What's wrong?" box. Needs the bot token. The trigger from a click lasts three seconds. */
export async function openNoteBox(triggerId: string, context: NoteContext, callLine: string) {
  const token = process.env.SLACK_BOT_TOKEN?.trim();
  if (!token) return { ok: false as const, error: "no bot token" };
  const view = {
    type: "modal",
    callback_id: NOTE_CALLBACK,
    private_metadata: JSON.stringify(context),
    title: { type: "plain_text", text: "What's wrong?" },
    submit: { type: "plain_text", text: "Send" },
    close: { type: "plain_text", text: "Skip" },
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: `Your 👎 is saved for:\n*${callLine.slice(0, 2900)}*` } },
      {
        type: "input",
        block_id: NOTE_BLOCK,
        optional: true,
        label: { type: "plain_text", text: "Tell Maestro what it got wrong" },
        hint: { type: "plain_text", text: "Maestro reads this tomorrow morning and learns from it." },
        element: {
          type: "plain_text_input",
          action_id: NOTE_ACTION,
          multiline: true,
          max_length: 2000,
          placeholder: { type: "plain_text", text: "e.g. BBYS always lags a week, don't trim it on 7-day numbers" },
        },
      },
    ],
  };
  const response = await fetch("https://slack.com/api/views.open", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8", authorization: `Bearer ${token}` },
    body: JSON.stringify({ trigger_id: triggerId, view }),
  });
  const result = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  return result.ok ? { ok: true as const } : { ok: false as const, error: result.error ?? `HTTP ${response.status}` };
}
