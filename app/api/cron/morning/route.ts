// Vercel Cron calls this on school-day mornings: a short nudge about today,
// taken from last evening's digest. Nothing is read or sent on an ordinary day.

import { validCronRequest } from "../../../../src/auth.ts";
import { loadConfig } from "../../../../src/config.ts";
import { localDate } from "../../../../src/dates.ts";
import { reminderFor, sendReminder } from "../../../../src/push.ts";
import { listDigestDates, loadDigest } from "../../../../src/store.ts";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!validCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const today = localDate(new Date(), loadConfig().family.timeZone);
  const latest = (await listDigestDates())[0];
  const record = latest ? await loadDigest(latest) : null;
  const reminder = record && record.tomorrow === today ? reminderFor(record, today, "morning") : null;
  const pushed = reminder ? await sendReminder(reminder) : 0;
  return Response.json({ today, pushed });
}
