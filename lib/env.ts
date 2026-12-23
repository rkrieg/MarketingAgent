export const envGroups = [
  { id: "database", label: "Database", hint: "Postgres on Railway. Briefs, state, and people live here." },
  { id: "claude", label: "Claude", hint: "Writes the calls and bullets from numbers computed in code." },
  { id: "meta", label: "Meta", hint: "Read-only. Budgets, status, learning, disapprovals, hook and hold." },
  { id: "sheet", label: "Periscope sheet", hint: "Spend, leads, revenue, CPL, ROAS and funnel rates." },
  { id: "slack", label: "Slack", hint: "Pings a channel only when someone should act or a run failed." },
  { id: "security", label: "Security", hint: "Protects the morning job and signs the login cookie." },
] as const;

export const envFields = [
  { key: "DATABASE_URL", group: "database", hint: "Railway Postgres connection string" },
  { key: "ANTHROPIC_API_KEY", group: "claude", hint: "Claude API key" },
  { key: "ANTHROPIC_MODEL", group: "claude", hint: "Model id for the morning brief" },
  { key: "META_ACCESS_TOKEN", group: "meta", hint: "System user token, read-only" },
  { key: "META_AD_ACCOUNT_ID", group: "meta", hint: "Ad account id, numbers only" },
  { key: "META_API_VERSION", group: "meta", hint: "Graph API version, for example v23.0" },
  { key: "GOOGLE_CLIENT_EMAIL", group: "sheet", hint: "Service account email. Share the sheet with it." },
  { key: "GOOGLE_PRIVATE_KEY", group: "sheet", hint: "Service account private key" },
  { key: "PERISCOPE_SPREADSHEET_ID", group: "sheet", hint: "Id from the sheet URL" },
  { key: "PERISCOPE_TAB_NAME", group: "sheet", hint: "Defaults to Periscope Data", optional: true },
  { key: "SLACK_WEBHOOK_URL", group: "slack", hint: "Incoming webhook. Without it, briefs still show here.", optional: true },
  { key: "SLACK_SIGNING_SECRET", group: "slack", hint: "Turns on 👍 / 👎 buttons in Slack. From the Slack app's Basic Information page.", optional: true },
  { key: "SLACK_BOT_TOKEN", group: "slack", hint: "Opens the \"What's wrong?\" box after 👎. Bot User OAuth Token (xoxb-).", optional: true },
  { key: "CRON_SECRET", group: "security", hint: "Bearer token for the morning job" },
  { key: "AUTH_SECRET", group: "security", hint: "Signs the login session. Falls back to CRON_SECRET.", optional: true },
] as const;

export function envChecklist() {
  return envFields.map((field) => ({
    ...field,
    optional: "optional" in field ? field.optional : false,
    set: Boolean(process.env[field.key]?.trim()),
  }));
}
