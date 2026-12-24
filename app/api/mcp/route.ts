import { createMcpHandler } from "@modelcontextprotocol/server";
import { userForKey } from "@/lib/connector/keys";
import { buildServer, type ConnectorUser } from "@/lib/connector/server";

// The Maestro connector for Claude (remote MCP, stateless). Claude sends the person's key as "Authorization: Bearer <key>".
// Keys are made on /app/claude.

function appUrlFrom(request: Request | undefined) {
  const host = request?.headers.get("x-forwarded-host") ?? request?.headers.get("host");
  const proto = request?.headers.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : null;
}

const handler = createMcpHandler(
  ({ authInfo, requestInfo }) => buildServer(authInfo?.extra?.user as ConnectorUser, appUrlFrom(requestInfo)),
  { onerror: (error) => console.error("connector", error) },
);

const unauthorized = (message: string) =>
  Response.json(
    { error: message },
    { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="maestro"' } },
  );

async function serve(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const key = header.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!key) return unauthorized("Add your Maestro key. Make one on the Claude page in Maestro.");
  const user = await userForKey(key);
  if (!user) return unauthorized("This Maestro key doesn't work. It may have been removed. Make a new one on the Claude page in Maestro.");
  return handler.fetch(request, {
    authInfo: { token: key, clientId: user.id, scopes: [], extra: { user } },
  });
}

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
