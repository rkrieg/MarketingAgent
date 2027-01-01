import { createMcpHandler } from "@modelcontextprotocol/server";
import { shorten, logActivity } from "@/lib/activity";
import { appUrl } from "@/lib/app-url";
import { userForKey } from "@/lib/connector/keys";
import { buildServer, type ConnectorUser } from "@/lib/connector/server";

// The Maestro connector for Claude (remote MCP, stateless). Claude sends the person's key as "Authorization: Bearer <key>".
// Keys are made on /app/claude.

const appUrlFrom = (request: Request | undefined) => appUrl(request?.headers);

const handler = createMcpHandler(
  ({ authInfo, requestInfo }) => buildServer(authInfo?.extra?.user as ConnectorUser, appUrlFrom(requestInfo)),
  { onerror: (error) => console.error("connector", error) },
);

const unauthorized = (message: string) =>
  Response.json(
    { error: message },
    { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="maestro"' } },
  );

type RpcMessage = { method?: string; params?: { name?: string; arguments?: unknown; clientInfo?: unknown } };

// Claude connecting, and each Maestro tool it uses, go to the activity log. Listing tools and pings don't.
async function logCalls(request: Request, user: { id: string; email: string }) {
  const body: unknown = await request.clone().json().catch(() => null);
  const messages = (Array.isArray(body) ? body : [body]) as (RpcMessage | null)[];
  for (const message of messages) {
    if (message?.method === "initialize") {
      logActivity({ action: "claude_connected", source: "claude", user, detail: { client: shorten(message.params?.clientInfo) as Record<string, unknown> } }, request.headers);
    } else if (message?.method === "tools/call" && message.params?.name) {
      logActivity(
        { action: "claude_tool", source: "claude", user, target: message.params.name, detail: { arguments: shorten(message.params.arguments) } },
        request.headers,
      );
    }
  }
}

async function serve(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const key = header.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!key) return unauthorized("Add your Maestro key. Make one on the Claude page in Maestro.");
  const user = await userForKey(key);
  if (!user) return unauthorized("This Maestro key doesn't work. It may have been removed. Make a new one on the Claude page in Maestro.");
  if (request.method === "POST") await logCalls(request, user);
  return handler.fetch(request, {
    authInfo: { token: key, clientId: user.id, scopes: [], extra: { user } },
  });
}

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
