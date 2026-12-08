// A family's calendar feed: every upcoming school event, for "Add to my
// calendar". Phones refresh it, so moved or new events show up by themselves.
// The address holds the family's own key, like their home-screen link.

import { appPassword, readSession } from "../../../../src/auth.ts";
import { classTitle } from "../../../../src/classname.ts";
import { loadConfig } from "../../../../src/config.ts";
import { forFamily, getClass } from "../../../../src/families.ts";
import { buildIcs } from "../../../../src/ics.ts";
import { usefulNotes } from "../../../../src/notes.ts";
import { listDigestDates, loadDigest } from "../../../../src/store.ts";
import { localize } from "../../../../src/translate.ts";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }): Promise<Response> {
  const key = decodeURIComponent((await params).key).replace(/\.ics$/, "");
  const data = readSession(key, appPassword());
  const cfg = loadConfig();
  const cls = data ? await getClass(cfg.family.children[0]?.name ?? "Our child") : null;
  const family = cls?.families.find((f) => f.id === data?.f);
  if (!family) return new Response("Not found", { status: 404 });
  const latest = (await listDigestDates())[0];
  const record = latest ? await loadDigest(latest) : null;
  const own = record ? localize(forFamily(record, family.child), family.lang ?? "en") : null;
  const events = (own?.extraction.calendar ?? [])
    .filter((c) => c.date)
    .map((c) => ({
      title: c.topic,
      date: c.date!,
      start: c.all_day ? null : c.start_time,
      end: c.all_day ? null : c.end_time,
      location: c.location,
      notes: usefulNotes(c.topic, c.notes, c.location),
    }));
  return new Response(buildIcs(events, cfg.family.timeZone, new Date(), classTitle()), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" },
  });
}
