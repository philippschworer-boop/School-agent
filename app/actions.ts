"use server";

import { forgetFamily } from "../src/store.ts";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appPassword, checkPassword, readSession, SESSION_COOKIE, SESSION_MAX_AGE } from "../src/auth.ts";
import { loadConfig } from "../src/config.ts";
import { isIsoDate, localDate } from "../src/dates.ts";
import { getClass, joinClass, newInviteCode, removeFamily, setFamilyLang } from "../src/families.ts";
import { addSubscription, removeSubscription, sendReminder, vapidKeys } from "../src/push.ts";
import { runAndSave } from "../src/service.ts";
import { beforeChange, loadTicks, saveTicks } from "../src/store.ts";
import { homeKey, ownerChild, requireAdmin, requireSession, startSession } from "./session.ts";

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

/** A parent opens the class invite link and types their child's first name. */
export async function join(_prev: string | null, form: FormData): Promise<string | null> {
  const code = String(form.get("code") ?? "");
  const child = String(form.get("child") ?? "").trim();
  const lang = form.get("lang") === "fr" ? "fr" : "en";
  if (!child) return lang === "fr" ? "Tapez le prénom de votre enfant." : "Type your child's first name.";
  const family = await joinClass(ownerChild(), code, child, lang);
  if (!family) return lang === "fr" ? "Ce lien d'invitation ne marche plus. Demandez-en un nouveau." : "This invite link no longer works. Ask for a new one.";
  if ((family.lang ?? "en") !== lang) await setFamilyLang(ownerChild(), family.id, lang);
  await startSession({ f: family.id, a: false });
  redirect(`/?welcome=1&k=${homeKey(family.id)}`);
}

export async function logout(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

/** Reads the mailbox for one day, calls the model and stores the digest. */
export async function runNow(_prev: string | null, form: FormData): Promise<string | null> {
  await requireAdmin();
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

/** Ticks or unticks a checklist item for this family. Returns false if it could not be saved. */
export async function setDone(id: string, done: boolean): Promise<boolean> {
  const { family } = await requireSession();
  if (!/^[a-f0-9]{16}$/.test(id)) return false;
  try {
    beforeChange();
    const ticks = await loadTicks(family.id);
    if (done) ticks[id] = ticks[id] || new Date().toISOString();
    else delete ticks[id];
    await saveTicks(family.id, ticks);
    return true;
  } catch (e) {
    console.error("Saving a tick failed:", e);
    return false;
  }
}

/** The public half of the app's push keys, which the phone needs to subscribe. */
export async function pushPublicKey(): Promise<string> {
  await requireSession();
  return (await vapidKeys()).publicKey;
}

type Sub = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

export async function subscribePush(sub: Sub): Promise<boolean> {
  const { family } = await requireSession();
  if (!sub.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys.auth) return false;
  await addSubscription({
    endpoint: sub.endpoint,
    keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    addedAt: new Date().toISOString(),
    familyId: family.id,
  });
  return true;
}

export async function unsubscribePush(endpoint: string): Promise<void> {
  await requireSession();
  await removeSubscription(endpoint);
}

export async function testPush(): Promise<number> {
  const { family } = await requireSession();
  const fr = family.lang === "fr";
  return sendReminder(
    fr
      ? { title: "Les rappels sont activés", body: "Vous recevrez le programme de demain à 18 h et un rappel avant 7 h les jours où il se passe quelque chose." }
      : { title: "LFPH Digest reminders are on", body: "You'll get tomorrow's plan at 6 PM and a nudge before 7 AM on days with something special." },
    family.id,
  );
}

export async function removeFamilyAction(form: FormData): Promise<void> {
  await requireAdmin();
  const id = String(form.get("id") ?? "");
  await removeFamily(ownerChild(), id);
  await forgetFamily(id).catch(() => undefined);
  redirect("/#families");
}

export async function newInviteAction(): Promise<void> {
  await requireAdmin();
  await newInviteCode(ownerChild());
  redirect("/#families");
}

export async function switchLanguage(): Promise<void> {
  const { family } = await requireSession();
  await setFamilyLang(ownerChild(), family.id, family.lang === "fr" ? "en" : "fr");
  redirect("/");
}

/** Keeps a family signed in after opening its home link (the home-screen app). */
export async function adoptSession(key: string): Promise<void> {
  const data = readSession(key, appPassword());
  if (!data || data.a) return;
  const state = await getClass(ownerChild());
  if (!state.families.some((f) => f.id === data.f)) return;
  await startSession({ f: data.f, a: false });
}

/** Admin only: send the reminder for the latest plan again, and say what happened. */
export async function resendReminder(_prev: string | null): Promise<string | null> {
  await requireAdmin();
  const { resendEvening } = await import("../src/evening.ts");
  try {
    return await resendEvening(loadConfig());
  } catch (e) {
    return `Failed: ${e instanceof Error ? e.message : String(e)}`;
  }
}

/** Admin only: a family subscribed on the same phone twice (Safari and the home-screen app) gets each reminder twice. Keeps its newest phone. */
export async function keepNewestPhoneAction(form: FormData): Promise<void> {
  await requireAdmin();
  const { keepNewestPhone } = await import("../src/push.ts");
  await keepNewestPhone(String(form.get("id") ?? ""));
  redirect("/#families");
}
