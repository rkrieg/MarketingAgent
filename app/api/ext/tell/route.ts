import { extensionUser, tellFor } from "@/lib/extension/api";

// The person's own words from the Chrome extension's side panel. The key is checked in extensionUser. Read-only on Meta.
export async function POST(request: Request) {
  const user = await extensionUser(request);
  return user instanceof Response ? user : tellFor(user, request);
}
