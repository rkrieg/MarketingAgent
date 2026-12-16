export const envFields = [
  {
    key: "DATABASE_URL",
    hint: "Railway Postgres connection string",
  },
  {
    key: "ANTHROPIC_API_KEY",
    hint: "Claude API key",
  },
  {
    key: "ANTHROPIC_MODEL",
    hint: "Model id for the morning brief",
  },
  {
    key: "META_ACCESS_TOKEN",
    hint: "Meta system user token, read-only",
  },
  {
    key: "META_AD_ACCOUNT_ID",
    hint: "Ad account id, numbers only",
  },
  {
    key: "META_API_VERSION",
    hint: "Graph API version, for example v23.0",
  },
  {
    key: "GOOGLE_CLIENT_EMAIL",
    hint: "Service account email. Share the sheet with it.",
  },
  {
    key: "GOOGLE_PRIVATE_KEY",
    hint: "Service account private key",
  },
  {
    key: "PERISCOPE_SPREADSHEET_ID",
    hint: "Id from the Periscope sheet URL",
  },
  {
    key: "PERISCOPE_TAB_NAME",
    hint: "Tab name. Default is Periscope Data",
  },
  {
    key: "SLACK_WEBHOOK_URL",
    hint: "Incoming webhook for mornings that need a person",
  },
  {
    key: "CRON_SECRET",
    hint: "Bearer token for the morning job",
  },
  {
    key: "AUTH_SECRET",
    hint: "Signs the login session",
  },
  {
    key: "LOGIN_EMAIL",
    hint: "Email allowed to sign in",
  },
  {
    key: "LOGIN_PASSWORD",
    hint: "Password for that email",
  },
] as const;

export function envChecklist() {
  return envFields.map((field) => ({
    ...field,
    set: Boolean(process.env[field.key]?.trim()),
  }));
}
