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

type MetaError = { message?: string; code?: number; is_transient?: boolean };

// Too many calls. On Meta's development tier the block lasts about five minutes.
const LIMIT_CODES = new Set([4, 17, 32, 613, 80000, 80004]);
const LIMIT_WAITS_MS = [30_000, 330_000];
const OUTAGE_WAITS_MS = [5_000, 15_000];

function retryWaits(status: number, error?: MetaError) {
  if (LIMIT_CODES.has(error?.code ?? -1)) return LIMIT_WAITS_MS;
  if (status >= 500 || error?.is_transient) return OUTAGE_WAITS_MS;
  return [];
}

// GET only. Waits and tries again when Meta is busy, so one refusal does not cost the day's brief.
async function getJson<T>(url: string | URL, token: string): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const body = (await response.json().catch(() => ({}))) as { error?: MetaError };
    if (response.ok) return body as T;

    const wait = retryWaits(response.status, body.error)[attempt];
    if (wait === undefined) {
      throw new Error(body.error?.message || `Meta request failed (${response.status})`);
    }
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

// Read-only. Use this for budgets, status, learning stage, disapprovals,
// hook rate, and hold rate. Spend and ROAS come from the Periscope sheet.
export async function metaGet<T>(path: string, params: Record<string, string> = {}) {
  const { token, version } = requireMetaEnv();
  const url = new URL(`${GRAPH}/${version}/${path.replace(/^\//, "")}`);

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  return getJson<T>(url, token);
}

type Page<T> = { data?: T[]; paging?: { next?: string } };

// Follows paging.next. Still GET only.
export async function metaGetAll<T>(path: string, params: Record<string, string> = {}, maxPages = 40) {
  const { token } = requireMetaEnv();
  const out: T[] = [];
  let page = await metaGet<Page<T>>(path, { limit: "500", ...params });

  for (let i = 0; ; i += 1) {
    out.push(...(page.data ?? []));
    const next = page.paging?.next;
    if (!next || i + 1 >= maxPages) break;

    page = await getJson<Page<T>>(next, token);
  }

  return out;
}

export function metaAccountPath() {
  const { accountId } = requireMetaEnv();
  return `act_${accountId}`;
}
