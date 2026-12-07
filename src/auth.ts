// The owner logs in with APP_PASSWORD; other families join through the class
// invite link. The session cookie names the family and is signed with a key
// derived from APP_PASSWORD, so changing the password logs everyone out.

import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "school_agent_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 90; // 90 days

function token(password: string): string {
  return createHmac("sha256", password).update("school-agent-session-v1").digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function appPassword(env: Record<string, string | undefined> = process.env): string {
  const p = env.APP_PASSWORD ?? "";
  if (p.length < 8) throw new Error("Set APP_PASSWORD (8+ characters) in the Vercel project settings.");
  return p;
}

export interface SessionData {
  /** Family id; "owner" for the person who set the app up. */
  f: string;
  /** May see the invite link and manage families. */
  a: boolean;
}

function sign(payload: string, password: string): string {
  return createHmac("sha256", password).update(`school-agent-session-v2:${payload}`).digest("base64url");
}

export function makeSession(data: SessionData, password: string): string {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `v2.${payload}.${sign(payload, password)}`;
}

export function checkPassword(attempt: string, password: string): string | null {
  return same(attempt, password) ? makeSession({ f: "owner", a: true }, password) : null;
}

export function readSession(cookie: string | undefined, password: string): SessionData | null {
  if (!cookie) return null;
  // Cookies from before families existed belong to the owner.
  if (same(cookie, token(password))) return { f: "owner", a: true };
  const [v, payload, mac] = cookie.split(".");
  if (v !== "v2" || !payload || !mac || !same(mac, sign(payload, password))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as SessionData;
    return typeof data.f === "string" ? { f: data.f, a: data.a === true } : null;
  } catch {
    return null;
  }
}

export function validSession(cookie: string | undefined, password: string): boolean {
  return readSession(cookie, password) !== null;
}

export function validCronRequest(authorization: string | null, secret: string | undefined): boolean {
  return Boolean(secret) && Boolean(authorization) && same(authorization!, `Bearer ${secret}`);
}
