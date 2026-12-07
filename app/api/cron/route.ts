// Vercel Cron calls this on weekdays (see vercel.json) with
// "Authorization: Bearer $CRON_SECRET".

import { validCronRequest } from "../../../src/auth.ts";
import { loadConfig } from "../../../src/config.ts";
import { localDate } from "../../../src/dates.ts";
import { runDigest } from "../../../src/pipeline.ts";
import { sendDigestEmail } from "../../../src/send.ts";
import { saveDigest } from "../../../src/store.ts";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!validCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const cfg = loadConfig();
  const date = localDate(new Date(), cfg.family.timeZone);
  const record = await runDigest(cfg, date);
  await saveDigest(record);
  if (cfg.smtp) await sendDigestEmail(cfg.smtp, record.subject, `${record.text}\n${process.env.APP_URL ?? ""}`);
  return Response.json({ date, messages: record.messages.length, emailed: Boolean(cfg.smtp) });
}
