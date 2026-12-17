import { google } from "googleapis";
import { parsePeriscope } from "./parse";

// Spend, leads, revenue, CPL, RPL, ROAS, and funnel rates live here.
// Keep these numbers separate from anything read off Meta.
export async function readPeriscope() {
  const email = process.env.GOOGLE_CLIENT_EMAIL?.trim();
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const spreadsheetId = process.env.PERISCOPE_SPREADSHEET_ID?.trim();
  const tab = process.env.PERISCOPE_TAB_NAME?.trim() || "Periscope Data";

  const missing = [
    !email && "GOOGLE_CLIENT_EMAIL",
    !key && "GOOGLE_PRIVATE_KEY",
    !spreadsheetId && "PERISCOPE_SPREADSHEET_ID",
  ].filter(Boolean);
  if (!email || !key || !spreadsheetId) {
    throw new Error(`${missing.join(", ")} not set`);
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
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "FORMATTED_STRING",
  });

  return parsePeriscope(response.data.values ?? []);
}
