// "Add to calendar": returns one event as an .ics file built from the link's
// own query, so it holds nothing the link doesn't already show.

import { loadConfig } from "../../../src/config.ts";
import { buildIcs, parseIcsQuery } from "../../../src/ics.ts";

export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  const event = parseIcsQuery(new URL(request.url).searchParams);
  if (!event) return new Response("Bad event", { status: 400 });
  const name = event.title.replace(/[^\p{L}\p{N} -]+/gu, "").trim().slice(0, 40) || "event";
  return new Response(buildIcs(event, loadConfig().family.timeZone), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${encodeURIComponent(name)}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
