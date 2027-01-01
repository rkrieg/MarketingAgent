// The address people should use for Maestro, in links sent to Slack, email, Claude and the extension.
// APP_URL comes first (set in Railway), so links never follow a Host header someone sent and the old
// Railway address isn't handed out. Without it (local dev), the address the request came in on.
export function appUrl(headers?: Pick<Headers, "get"> | null): string | null {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const host = headers?.get("x-forwarded-host") ?? headers?.get("host");
  if (!host) return null;
  const local = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const proto = headers?.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${proto}://${host}`;
}
