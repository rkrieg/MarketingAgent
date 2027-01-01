import { extensionUser, todayFor } from "@/lib/extension/api";

// Today's calls for the Chrome extension, keyed by Meta ID. The key is checked in extensionUser. Read-only on Meta.
export async function GET(request: Request) {
  const user = await extensionUser(request);
  return user instanceof Response ? user : todayFor(user, request);
}
