import { google } from "googleapis";

// Spend, leads, revenue, CPL, RPL, ROAS, and funnel rates live here.
// Keep these numbers separate from anything read off Meta.
export async function readPeriscopeRows() {
  const email = process.env.GOOGLE_CLIENT_EMAIL?.trim();
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const spreadsheetId = process.env.PERISCOPE_SPREADSHEET_ID?.trim();
  const tab = process.env.PERISCOPE_TAB_NAME?.trim() || "Periscope Data";

  if (!email || !key || !spreadsheetId) {
    throw new Error("Periscope env is incomplete");
  }

  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: email,
      private_key: key,
    },
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
  });
  const sheets = google.sheets({ version: "v4", auth });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${tab.replaceAll("'", "''")}'`,
  });

  return response.data.values ?? [];
}
