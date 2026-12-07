"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appPassword, checkPassword, SESSION_COOKIE, SESSION_MAX_AGE } from "../src/auth.ts";
import { loadConfig } from "../src/config.ts";
import { isIsoDate, localDate } from "../src/dates.ts";
import { runAndSave } from "../src/service.ts";
import { loadDone, saveDone } from "../src/store.ts";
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
  const startOver = form.get("startOver") === "on";
  try {
    await runAndSave(cfg, date, { days, startOver });
  } catch (e) {
    console.error("Run now failed:", e);
    return e instanceof Error ? e.message : String(e);
  }
  redirect(`/?date=${date}`);
}

/** Ticks or unticks a checklist item. Returns false if it could not be saved. */
export async function setDone(id: string, done: boolean): Promise<boolean> {
  await requireSession();
  if (!/^[a-f0-9]{16}$/.test(id)) return false;
  try {
    const ids = new Set(await loadDone());
    if (done) ids.add(id);
    else ids.delete(id);
    await saveDone([...ids]);
    return true;
  } catch (e) {
    console.error("Saving a tick failed:", e);
    return false;
  }
}
