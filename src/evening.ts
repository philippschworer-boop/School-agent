// The evening update: read new mail, save the digest, send the email and the
// phone reminder. The first cron runs it; later "retry" crons run it again
// only if it hasn't finished yet that evening (Gemini is sometimes busy).

import type { Config } from "./config.ts";
import { localDate, weekday } from "./dates.ts";
import { remindFamilies } from "./push.ts";
import { sendDigestEmail } from "./send.ts";
import { runAndSave } from "./service.ts";
import { loadEvening, saveEvening } from "./store.ts";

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
  // Phone reminder for tomorrow, quiet on an ordinary day. On Sunday, the week ahead instead.
  const sunday = weekday(date) === "Sunday";
  const pushed = await remindFamilies(record, record.tomorrow, sunday ? "week" : "evening").catch((e) => (console.error("Push failed:", e), 0));
  await saveEvening({ date, at: new Date().toISOString() });
  return { date, messages: record.messages.length, emailed: Boolean(cfg.smtp), pushed };
}
