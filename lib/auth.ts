const COOKIE = "maestro_session";
const WEEK = 60 * 60 * 24 * 7;

function secret() {
  return process.env.AUTH_SECRET?.trim() || process.env.CRON_SECRET?.trim() || "";
}

function accounts() {
  return [
    [process.env.LOGIN_EMAIL, process.env.LOGIN_PASSWORD],
    [process.env.LOGIN_EMAIL_2, process.env.LOGIN_PASSWORD_2],
  ].flatMap(([email, password]) => {
    const normalized = email?.trim().toLowerCase();
    const pass = password ?? "";
    if (!normalized || !pass) return [];
    return [{ email: normalized, password: pass }];
  });
}

function toBase64Url(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(value: string) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function bytesToHex(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmac(value: string, key: string) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(value));
  return bytesToHex(signature);
}

async function same(left: string, right: string) {
  const [a, b] = await Promise.all([hmac(left, "maestro"), hmac(right, "maestro")]);
  let mismatch = a.length === b.length ? 0 : 1;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return mismatch === 0;
}

export async function checkLogin(email: string, password: string) {
  const normalized = email.trim().toLowerCase();
  const match = accounts().find((account) => account.email === normalized);
  if (!match) return false;
  return same(password, match.password);
}

export async function createSession(email: string) {
  const key = secret();
  if (!key) throw new Error("AUTH_SECRET is not set");
  const payload = toBase64Url(
    JSON.stringify({ email: email.trim().toLowerCase(), exp: Date.now() + WEEK * 1000 }),
  );
  return `${payload}.${await hmac(payload, key)}`;
}

export async function readSession(token: string | undefined) {
  const key = secret();
  if (!token || !key) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature || !(await same(signature, await hmac(payload, key)))) return null;
  try {
    const data = JSON.parse(fromBase64Url(payload)) as {
      email?: string;
      exp?: number;
    };
    if (!data.email || !data.exp || data.exp < Date.now()) return null;
    return data.email;
  } catch {
    return null;
  }
}

export const sessionCookie = {
  name: COOKIE,
  options: {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: WEEK,
  },
};
