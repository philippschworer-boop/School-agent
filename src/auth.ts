// One shared password (APP_PASSWORD) for the family. The session cookie holds
// an HMAC derived from it, so changing the password logs everyone out.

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

export function checkPassword(attempt: string, password: string): string | null {
  return same(attempt, password) ? token(password) : null;
}

export function validSession(cookie: string | undefined, password: string): boolean {
  return Boolean(cookie) && same(cookie!, token(password));
}

export function validCronRequest(authorization: string | null, secret: string | undefined): boolean {
  return Boolean(secret) && Boolean(authorization) && same(authorization!, `Bearer ${secret}`);
}
