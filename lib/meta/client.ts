const GRAPH = "https://graph.facebook.com";

function requireMetaEnv() {
  const token = process.env.META_ACCESS_TOKEN?.trim();
  const accountId = process.env.META_AD_ACCOUNT_ID?.trim().replace(/^act_/, "");
  const version = process.env.META_API_VERSION?.trim();

  if (!token || !accountId || !version) {
    throw new Error("Meta env is incomplete");
  }

  return { token, accountId, version };
}

// Read-only. Use this for budgets, status, learning stage, disapprovals,
// hook rate, and hold rate. Spend and ROAS come from the Periscope sheet.
export async function metaGet<T>(path: string, params: Record<string, string> = {}) {
  const { token, version } = requireMetaEnv();
  const url = new URL(`${GRAPH}/${version}/${path.replace(/^\//, "")}`);

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const body = (await response.json()) as { error?: { message?: string } };

  if (!response.ok) {
    throw new Error(body.error?.message || `Meta request failed (${response.status})`);
  }

  return body as T;
}

export function metaAccountPath() {
  const { accountId } = requireMetaEnv();
  return `act_${accountId}`;
}
