// Vercel Cron calls this on school-day mornings: a short nudge about today,
// taken from last evening's digest. Nothing is read or sent on an ordinary day.
//
// Hobby crons fire at any minute within their hour, so two are scheduled (04 and
// 05 UTC) and only the one that lands between 6:00 and 6:59 local time sends:
// 05 UTC in winter, 04 UTC in summer. The nudge arrives before 7 AM year-round.

import { validCronRequest } from "../../../../src/auth.ts";
import { loadConfig } from "../../../../src/config.ts";
import { localDate } from "../../../../src/dates.ts";
import { remindFamilies } from "../../../../src/push.ts";
import { listDigestDates, loadDigest } from "../../../../src/store.ts";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!validCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const tz = loadConfig().family.timeZone;
  const now = new Date();
  const today = localDate(now, tz);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
  if (hour !== 6 && !new URL(request.url).searchParams.has("force")) return Response.json({ today, hour, pushed: 0, skipped: "not 6 AM here" });
  const latest = (await listDigestDates())[0];
  const record = latest ? await loadDigest(latest) : null;
  const pushed = record && record.tomorrow === today ? await remindFamilies(record, today, "morning") : 0;
  return Response.json({ today, pushed });
}
