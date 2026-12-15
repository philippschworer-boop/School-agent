// The evening update: read new mail, save the digest, send the email and the
// phone reminder. The first cron runs it; later "retry" crons run it again
// only if it hasn't finished yet that evening (Gemini is sometimes busy).

import type { Config } from "./config.ts";
import { addDays, localDate, weekday } from "./dates.ts";
import { alertReason, sendAlert } from "./alert.ts";
import { remindFamilies, type ReminderKind } from "./push.ts";
import { breakOn, noSchoolOn } from "./schoolsite.ts";
import { sendDigestEmail } from "./send.ts";
import { runAndSave } from "./service.ts";
import { listDigestDates, loadDigest, loadEvening, loadPush, loadSchoolInfo, saveEvening } from "./store.ts";

export interface EveningResult {
  date: string;
  skipped?: string;
  tomorrow?: string;
  kind?: string | null;
  /** Families that had something to be reminded of. */
  reminders?: number;
  phones?: number;
  messages?: number;
  emailed?: boolean;
  pushed?: number;
  error?: string;
}

export async function eveningUpdate(
  cfg: Config,
  opts: { onlyIfMissing?: boolean; final?: boolean; now?: Date; wait?: (ms: number) => Promise<void> } = {},
): Promise<EveningResult> {
  const date = localDate(opts.now ?? new Date(), cfg.family.timeZone);
  const last = await loadEvening();
  if (opts.onlyIfMissing && last?.date === date && last.done !== false) return { date, skipped: "already done" };
  try {
    const result = await eveningRun(cfg, date, opts.wait);
    console.log("Evening update:", JSON.stringify(result));
    return result;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("Evening update failed:", error);
    await saveEvening({ date, at: new Date().toISOString(), done: false, error: error.slice(0, 300) }).catch(() => undefined);
    // The last retry of the evening: tell a human, since nothing else will.
    if (opts.final) await sendAlert(cfg, "tonight's update failed", `The evening update failed three times tonight, so no reminder went out.

Error: ${error}`);
    throw e;
  }
}

async function eveningRun(cfg: Config, date: string, waitFn?: (ms: number) => Promise<void>): Promise<EveningResult> {
  const opts = { wait: waitFn };
  const wait = opts.wait ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  // Three days back covers a weekend; emails already read are skipped.
  // If every model is busy, wait a minute and try once more before giving up to the next retry.
  const record = await runAndSave(cfg, date, { days: 3 }).catch(async (e) => {
    console.error("Evening update failed, trying again in a minute:", e instanceof Error ? e.message : e);
    await wait(60_000);
    return runAndSave(cfg, date, { days: 3 });
  });
  if (cfg.smtp) await sendDigestEmail(cfg.smtp, record.subject, `${record.text}\n${process.env.APP_URL ?? ""}`);
  // Phone reminder: tomorrow's plan, the week ahead on Sunday, or a word about the holidays.
  const info = await loadSchoolInfo().catch(() => ({}));
  const kind = eveningKind(date, record.tomorrow, noSchoolOn(info));
  const label = kind === "holidays" ? (breakOn(info, addDays(date, 1))?.label ?? null) : null;
  const problems: string[] = [];
  const attempted: string[] = [];
  const pushed = kind
    ? await remindFamilies(record, record.tomorrow, kind, label, problems, attempted).catch((e) => {
        problems.push(e instanceof Error ? e.message : String(e));
        console.error("Push failed:", e);
        return 0;
      })
    : 0;
  const pushError = problems.length ? problems.join("; ").slice(0, 300) : undefined;
  const phones = (await loadPush().catch(() => ({ subscriptions: [] }))).subscriptions.length;
  // A quiet evening (nothing special tomorrow) sends nothing on purpose; only a reminder that failed counts.
  const reason = alertReason({ kind: attempted.length || problems.length ? kind : null, pushed, phones, problems });
  if (reason) await sendAlert(cfg, "tonight's reminder didn't go out", reason);
  await saveEvening({ date, at: new Date().toISOString(), done: true, pushed, kind, messages: record.messages.length, error: pushError });
  return { date, tomorrow: record.tomorrow, kind, reminders: attempted.length, messages: record.messages.length, emailed: Boolean(cfg.smtp), pushed, phones } as EveningResult;
}

/**
 * Which reminder fits this evening. Quiet on Friday (Sunday covers Monday) and
 * during holidays; "back" the evening before school starts again after a break,
 * "holidays" on the last school day before one.
 */
/** The admin's "Send tonight's reminder now": the latest digest's reminder, again, with what went wrong. */
export async function resendEvening(cfg: Config, now = new Date()): Promise<string> {
  const date = localDate(now, cfg.family.timeZone);
  const latest = (await listDigestDates())[0];
  const record = latest ? await loadDigest(latest) : null;
  if (!record) return "No digest yet.";
  const info = await loadSchoolInfo().catch(() => ({}));
  const kind = eveningKind(date, record.tomorrow, noSchoolOn(info)) ?? "evening";
  const label = kind === "holidays" ? (breakOn(info, addDays(date, 1))?.label ?? null) : null;
  const problems: string[] = [];
  const perFamily: string[] = [];
  const pushed = await remindFamilies(record, record.tomorrow, kind, label, problems, perFamily);
  const state = await loadPush();
  return `Sent ${kind} reminder for ${record.tomorrow} to ${pushed} of ${state.subscriptions.length} phone(s) (${perFamily.join(", ")}).${problems.length ? ` Problems: ${problems.join("; ")}` : ""}`;
}

export function eveningKind(date: string, tomorrow: string, noSchool: (d: string) => boolean): ReminderKind | null {
  const schoolDay = (d: string) => !["Saturday", "Sunday"].includes(weekday(d)) && !noSchool(d);
  if (tomorrow === addDays(date, 1)) {
    let daysOff = 0;
    for (let d = date; !schoolDay(d) && daysOff < 120; d = addDays(d, -1)) daysOff++;
    if (daysOff >= 3) return "back";
    return weekday(date) === "Sunday" ? "week" : "evening";
  }
  if (schoolDay(date) && tomorrow > addDays(date, 3)) return "holidays";
  return null;
}
