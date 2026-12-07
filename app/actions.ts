"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appPassword, checkPassword, SESSION_COOKIE, SESSION_MAX_AGE } from "../src/auth.ts";
import { loadConfig } from "../src/config.ts";
import { isIsoDate, localDate } from "../src/dates.ts";
import { runDigest } from "../src/pipeline.ts";
import { saveDigest } from "../src/store.ts";
import { requireSession } from "./session.ts";

export async function login(_prev: string | null, form: FormData): Promise<string | null> {
  const session = checkPassword(String(form.get("password") ?? ""), appPassword());
  if (!session) return "That password is not right.";
  (await cookies()).set(SESSION_COOKIE, session, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  redirect("/");
}

export async function logout(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

/** Reads the mailbox for one day, calls the model and stores the digest. */
export async function runNow(_prev: string | null, form: FormData): Promise<string | null> {
  await requireSession();
  const cfg = loadConfig();
  const requested = String(form.get("date") ?? "");
  const date = isIsoDate(requested) ? requested : localDate(new Date(), cfg.family.timeZone);
  const days = Math.min(31, Math.max(1, Number(form.get("days")) || 1));
  try {
    await saveDigest(await runDigest(cfg, date, { days }));
  } catch (e) {
    console.error("Run now failed:", e);
    return e instanceof Error ? e.message : String(e);
  }
  redirect(`/?date=${date}`);
}
