"use server";

import { currentUser } from "@/app/app/current-user";
import { logWeb, shorten } from "@/lib/activity";

/** A page opened in the app, with what the browser says about itself (time zone, languages, screen). */
export async function logPageView(page: unknown, client: unknown): Promise<void> {
  const user = await currentUser();
  if (!user) return;
  if (typeof page !== "string" || !page.startsWith("/app") || page.length > 500) return;
  const info = client && typeof client === "object" && !Array.isArray(client) ? (shorten(client, 200) as Record<string, unknown>) : null;
  await logWeb({ action: "page_viewed", user, target: page, client: info });
}
