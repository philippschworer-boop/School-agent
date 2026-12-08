// The evening update: read new mail, save the digest, send the email and the
// phone reminder. The first cron runs it; later "retry" crons run it again
// only if it hasn't finished yet that evening (Gemini is sometimes busy).

import type { Config } from "./config.ts";
import { addDays, localDate, weekday } from "./dates.ts";
import { remindFamilies, type ReminderKind } from "./push.ts";
import { breakOn, noSchoolOn } from "./schoolsite.ts";
import { sendDigestEmail } from "./send.ts";
import { runAndSave } from "./service.ts";
import { loadEvening, loadSchoolInfo, saveEvening } from "./store.ts";

export interface EveningResult {
  date: string;
  skipped?: string;
  messages?: number;
  emailed?: boolean;
  pushed?: number;
  error?: string;
}

export async function eveningUpdate(
  cfg: Config,
  opts: { onlyIfMissing?: boolean; now?: Date; wait?: (ms: number) => Promise<void> } = {},
): Promise<EveningResult> {
  const date = localDate(opts.now ?? new Date(), cfg.family.timeZone);
  if (opts.onlyIfMissing && (await loadEvening())?.date === date) return { date, skipped: "already done" };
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
  const pushed = kind ? await remindFamilies(record, record.tomorrow, kind, label).catch((e) => (console.error("Push failed:", e), 0)) : 0;
  await saveEvening({ date, at: new Date().toISOString() });
  return { date, messages: record.messages.length, emailed: Boolean(cfg.smtp), pushed };
}

/**
 * Which reminder fits this evening. Quiet on Friday (Sunday covers Monday) and
 * during holidays; "back" the evening before school starts again after a break,
 * "holidays" on the last school day before one.
 */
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
