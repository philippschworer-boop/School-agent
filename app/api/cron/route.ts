// Vercel Cron calls this on weekdays (see vercel.json) with
// "Authorization: Bearer $CRON_SECRET".

import { validCronRequest } from "../../../src/auth.ts";
import { loadConfig } from "../../../src/config.ts";
import { localDate } from "../../../src/dates.ts";
import { reminderFor, sendReminder } from "../../../src/push.ts";
import { sendDigestEmail } from "../../../src/send.ts";
import { runAndSave } from "../../../src/service.ts";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!validCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const cfg = loadConfig();
  const date = localDate(new Date(), cfg.family.timeZone);
  // Three days back covers a weekend; emails already read are skipped.
  const record = await runAndSave(cfg, date, { days: 3 });
  if (cfg.smtp) await sendDigestEmail(cfg.smtp, record.subject, `${record.text}\n${process.env.APP_URL ?? ""}`);
  // Phone reminder for tomorrow; quiet on an ordinary day.
  const reminder = reminderFor(record, record.tomorrow, "evening");
  const pushed = reminder ? await sendReminder(reminder).catch((e) => (console.error("Push failed:", e), 0)) : 0;
  return Response.json({ date, messages: record.messages.length, emailed: Boolean(cfg.smtp), pushed });
}
