// Phone reminders through Web Push: the browser (or the app added to the
// home screen) subscribes once, and the cron jobs send short notices.

import { generateVAPIDKeys, sendNotification } from "web-push";
import { loadConfig } from "./config.ts";
import { addDays } from "./dates.ts";
import { iconFor } from "./icons.ts";

import { forFamily, getClass } from "./families.ts";
import { localize, type Lang } from "./translate.ts";
import type { DigestRecord } from "./pipeline.ts";
import { isStaffNote, sentence, usefulNotes, withoutRepeats } from "./notes.ts";
import { beforeChange, loadPush, savePush, type PushState } from "./store.ts";

export interface Reminder {
  title: string;
  body: string;
}

/** The app's push keys, made and saved the first time they are needed. */
export async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const state = await loadPush();
  if (state.vapid) return state.vapid;
  const vapid = generateVAPIDKeys();
  await savePush({ ...state, vapid });
  return vapid;
}

export async function addSubscription(sub: PushState["subscriptions"][number]): Promise<void> {
  beforeChange();
  await vapidKeys();
  const state = await loadPush();
  const others = state.subscriptions.filter((s) => s.endpoint !== sub.endpoint);
  await savePush({ ...state, subscriptions: [...others, sub] });
}

export async function removeSubscription(endpoint: string): Promise<void> {
  beforeChange();
  const state = await loadPush();
  await savePush({ ...state, subscriptions: state.subscriptions.filter((s) => s.endpoint !== endpoint) });
}

/** Phones subscribed before families existed belong to the owner. */
/** Keeps only the most recently added phone of one family. */
export async function keepNewestPhone(familyId: string): Promise<void> {
  beforeChange();
  const state = await loadPush();
  const own = state.subscriptions.filter((s) => familyOf(s) === familyId).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
  if (own.length < 2) return;
  const drop = new Set(own.slice(0, -1).map((s) => s.endpoint));
  await savePush({ ...state, subscriptions: state.subscriptions.filter((s) => !drop.has(s.endpoint)) });
}

export const familyOf = (s: PushState["subscriptions"][number]) => s.familyId ?? "owner";

/**
 * Sends to one family's phones, or to every phone when no family is given.
 * Drops phones that have unsubscribed. Returns how many got it.
 */
export async function sendReminder(reminder: Reminder, familyId?: string, problems?: string[]): Promise<number> {
  const state = await loadPush();
  const targets = state.subscriptions.filter((s) => !familyId || familyOf(s) === familyId);
  if (!state.vapid || targets.length === 0) return 0;
  const options = { vapidDetails: { subject: "https://schoolagentphlf.vercel.app", ...state.vapid }, TTL: 6 * 3600, urgency: "high" as const };
  const gone: string[] = [];
  let sent = 0;
  await Promise.all(
    targets.map(async (s) => {
      try {
        await sendNotification(s, JSON.stringify({ ...reminder, url: "/" }), options);
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        const body = (e as { body?: unknown }).body;
        problems?.push(`${status ?? "error"}${body ? ` ${String(body).slice(0, 120)}` : e instanceof Error ? ` ${e.message}` : ""}`);
        if (status === 404 || status === 410) gone.push(s.endpoint);
        else console.error("Push failed:", status ?? e, body ?? "");
      }
    }),
  );
  if (gone.length) await savePush({ ...state, subscriptions: state.subscriptions.filter((s) => !gone.includes(s.endpoint)) });
  return sent;
}

/**
 * What to say about a given day, in whole sentences: the title names what is
 * happening, the body says where, when and what to bring.
 * Returns null on an ordinary day, so the phone stays quiet.
 */
export function reminderFor(record: DigestRecord, day: string, when: "evening" | "morning", lang: Lang = "en"): Reminder | null {
  const fr = lang === "fr";
  const x = withoutRepeats(record.extraction);
  const events = x.calendar.filter((c) => c.date === day && !isStaffNote(c));
  const items = x.prep.filter((p) => p.due_date === day);
  if (events.length === 0 && items.length === 0) return null;

  const lines = [
    ...events.map((c) => {
      const note = usefulNotes(c.topic, c.notes, c.location);
      const place = c.location && !c.topic.toLowerCase().includes(c.location.toLowerCase()) ? (fr ? `, ${c.location}` : ` at ${c.location}`) : "";
      const time = c.all_day || !c.start_time ? "" : `, ${c.start_time}${c.end_time ? `–${c.end_time}` : ""}`;
      return `${iconFor(c.kind, c.topic)} ${c.topic}${place}${time}.${note ? ` ${sentence(note)}.` : ""}`;
    }),
    ...items.map((p) => `✅ ${sentence(p.what)}.`),
  ];
  const day0 = when === "evening" ? (fr ? "Demain" : "Tomorrow") : fr ? "Aujourd'hui" : "Today";
  const names = events.map((c) => c.topic);
  const what =
    names.length === 0 && items.length === 1
      ? sentence(items[0].what)
      : names.length === 0
      ? fr ? `${items.length === 1 ? "une chose" : `${items.length} choses`} à préparer` : `${items.length === 1 ? "one thing" : `${items.length} things`} to get ready`
      : names.length === 1
        ? names[0]
        : `${names[0]} ${fr ? "et" : "and"} ${names.length === 2 ? names[1] : fr ? `${names.length - 1} autres` : `${names.length - 1} more`}`;
  return { title: `${day0}${fr ? " : " : ": "}${what}`, body: lines.join("\n") };
}

/**
 * Sunday evening: the school week ahead, one line per day that has something.
 * `monday` is the first day; the five school days from it are covered.
 */
export function weekReminderFor(record: DigestRecord, monday: string, lang: Lang = "en"): Reminder | null {
  const x = record.extraction;
  const loc = lang === "fr" ? "fr-FR" : "en-GB";
  const lines: string[] = [];
  for (let i = 0; i < 5; i++) {
    const day = addDays(monday, i);
    const bits = [
      ...x.calendar.filter((c) => c.date === day).map((c) => c.topic + (c.all_day || !c.start_time ? "" : ` ${c.start_time}`)),
      ...x.prep.filter((p) => p.due_date === day).map((p) => sentence(p.what)),
    ];
    if (bits.length === 0) continue;
    const name = new Date(`${day}T12:00:00Z`).toLocaleDateString(loc, { weekday: "short", timeZone: "UTC" });
    lines.push(`${name.charAt(0).toUpperCase()}${name.slice(1)}: ${[...new Set(bits)].join(" · ")}`);
  }
  if (lines.length === 0) return null;
  return { title: lang === "fr" ? "La semaine à l'école" : "This week at school", body: lines.join("\n") };
}

/** The evening before school starts again after a break: always sent, with anything planned. */
export function backToSchoolFor(record: DigestRecord, day: string, lang: Lang = "en"): Reminder {
  const fr = lang === "fr";
  const plan = reminderFor(record, day, "evening", lang);
  return {
    title: fr ? "Reprise de l'école demain" : "Back to school tomorrow",
    body: plan ? `${plan.title.replace(/^[^:]+:\s*/, "")}\n${plan.body}` : fr ? "L'école reprend demain." : "School starts again tomorrow.",
  };
}

/** The last school day before a break. */
export function holidaysFor(backOn: string, label: string | null, lang: Lang = "en"): Reminder {
  const fr = lang === "fr";
  const when = new Date(`${backOn}T12:00:00Z`).toLocaleDateString(fr ? "fr-FR" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return {
    title: label ? `🎉 ${label}` : fr ? "🎉 Vacances" : "🎉 Holidays",
    body: fr ? `Pas d'école jusqu'au retour, ${when}.` : `No school until ${when}.`,
  };
}

export type ReminderKind = "evening" | "morning" | "week" | "back" | "holidays";

/** Sends each family its own reminder about a day: class-wide items plus their own child's. */
export async function remindFamilies(
  record: DigestRecord,
  day: string,
  when: ReminderKind,
  label: string | null = null,
  problems?: string[],
  perFamily?: string[],
): Promise<number> {
  const state = await loadPush();
  const families = new Set(state.subscriptions.map(familyOf));
  if (families.size === 0) return 0;
  const cls = await getClass(loadConfig().family.children[0]?.name ?? "Our child");
  let sent = 0;
  for (const f of cls.families.filter((f) => families.has(f.id))) {
    const lang = f.lang ?? "en";
    const own = localize(forFamily(record, f.child), lang);
    const reminder =
      when === "week"
        ? weekReminderFor(own, day, lang)
        : when === "back"
          ? backToSchoolFor(own, day, lang)
          : when === "holidays"
            ? holidaysFor(day, label, lang)
            : reminderFor(own, day, when, lang);
    if (reminder) {
      const n = await sendReminder(reminder, f.id, problems);
      sent += n;
      perFamily?.push(`${f.child} ${n}`);
    }
    // Nothing special that day: no reminder, on purpose.
  }
  return sent;
}
