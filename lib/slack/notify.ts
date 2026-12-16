export async function notifySlack(text: string) {
  const url = process.env.SLACK_WEBHOOK_URL?.trim();
  if (!url) {
    throw new Error("SLACK_WEBHOOK_URL is not set");
  }

  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    throw new Error(`Slack webhook failed (${response.status})`);
  }
}
