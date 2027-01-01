import { extensionUser, rateFor } from "@/lib/extension/api";

// 👍 / 👎 on one call from the Chrome extension. The key is checked in extensionUser. Read-only on Meta.
export async function POST(request: Request) {
  const user = await extensionUser(request);
  return user instanceof Response ? user : rateFor(user, request);
}
