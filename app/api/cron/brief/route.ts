import { NextResponse } from "next/server";
import { appUrl } from "@/lib/app-url";
import { pruneActivity } from "@/lib/activity";
import { runBrief } from "@/lib/brief/run";
import { notifySlack } from "@/lib/slack/notify";

// The morning job. Read-only on Meta. Saves the brief, overwrites brief_state,
// and calls Slack only when someone should act or the run failed.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const header = request.headers.get("authorization");

  if (!secret || header !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  // The activity log keeps a year. A failure here never stops the brief.
  await pruneActivity().catch((error) => console.error("activity cleanup failed", error));

  try {
    const result = await runBrief({ appUrl: appUrl(request.headers) ?? undefined });
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    let slack = "not configured";
    if (process.env.SLACK_WEBHOOK_URL?.trim()) {
      try {
        await notifySlack(`*Maestro morning brief failed.* Nothing was saved.\n${message}`);
        slack = "sent";
      } catch (slackError) {
        slack = `failed: ${slackError instanceof Error ? slackError.message : String(slackError)}`;
      }
    }
    return NextResponse.json({ ok: false, error: message, slack }, { status: 500 });
  }
}
