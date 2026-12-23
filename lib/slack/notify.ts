// Posts to the channel. With blocks, text is what notifications show.
// If Slack refuses the blocks, the plain text goes out alone so the alert is never lost.
export async function notifySlack(text: string, blocks?: object[]) {
  const url = process.env.SLACK_WEBHOOK_URL?.trim();
  if (!url) {
    throw new Error("SLACK_WEBHOOK_URL is not set");
  }

  const post = (body: object) =>
    fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  let response = await post(blocks ? { text, blocks } : { text });
  if (!response.ok && blocks && response.status === 400) {
    response = await post({ text });
  }

  if (!response.ok) {
    throw new Error(`Slack webhook failed (${response.status})`);
  }
}

// Buttons only go out once Slack can send clicks back (Interactivity on, signing secret set).
// Without that, a click would show people an error.
export function slackButtonsOn() {
  return Boolean(process.env.SLACK_SIGNING_SECRET?.trim());
}
