// One calendar event as an .ics file, so "Add to calendar" opens the phone's
// own calendar with everything filled in.

import { createHash } from "node:crypto";
import { addDays } from "./dates.ts";

export interface IcsEvent {
  title: string;
  date: string; // YYYY-MM-DD
  start?: string | null; // HH:MM, local
  end?: string | null;
  location?: string | null;
  notes?: string | null;
}

/** The query string for /api/ics. */
export function icsQuery(e: IcsEvent): string {
  const q = new URLSearchParams({ t: e.title, d: e.date });
  if (e.start) q.set("s", e.start);
  if (e.end) q.set("e", e.end);
  if (e.location) q.set("l", e.location);
  if (e.notes) q.set("n", e.notes);
  return q.toString();
}

export function parseIcsQuery(q: URLSearchParams): IcsEvent | null {
  const title = q.get("t")?.slice(0, 200);
  const date = q.get("d");
  if (!title || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time = (k: string) => {
    const v = q.get(k);
    return v && /^\d{2}:\d{2}$/.test(v) ? v : null;
  };
  return { title, date, start: time("s"), end: time("e"), location: q.get("l")?.slice(0, 200), notes: q.get("n")?.slice(0, 500) };
}

/** Minutes the zone is ahead of UTC at a given instant. */
function offsetMinutes(utcMs: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(utcMs))
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return Math.round((asUtc - Math.floor(utcMs / 60000) * 60000) / 60000);
}

/** A local wall-clock time in `timeZone` as a UTC instant. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  return new Date(guess - offsetMinutes(guess - offsetMinutes(guess, timeZone) * 60000, timeZone) * 60000);
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Folds lines over 75 octets, as the format asks. */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let n = 74;
    while (Buffer.byteLength(rest.slice(0, n)) > 74) n--;
    out.push(rest.slice(0, n));
    rest = ` ${rest.slice(n)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

function vevent(e: IcsEvent, timeZone: string, now: Date): string[] {
  const uid = createHash("sha256").update(`${e.date}|${e.title}`).digest("hex").slice(0, 16);
  const when = e.start
    ? (() => {
        const start = zonedToUtc(e.date, e.start, timeZone);
        const end = e.end ? zonedToUtc(e.date, e.end, timeZone) : new Date(start.getTime() + 60 * 60000);
        return [`DTSTART:${stamp(start)}`, `DTEND:${stamp(end > start ? end : new Date(start.getTime() + 60 * 60000))}`];
      })()
    : [`DTSTART;VALUE=DATE:${e.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${addDays(e.date, 1).replace(/-/g, "")}`];
  return [
    "BEGIN:VEVENT",
    `UID:${uid}@school-digest`,
    `DTSTAMP:${stamp(now)}`,
    ...when,
    `SUMMARY:${escape(e.title)}`,
    ...(e.location ? [`LOCATION:${escape(e.location)}`] : []),
    ...(e.notes ? [`DESCRIPTION:${escape(e.notes)}`] : []),
    "END:VEVENT",
  ];
}

/** A calendar file with one or more events; `name` makes it a named, refreshing feed. */
export function buildIcs(events: IcsEvent | IcsEvent[], timeZone: string, now = new Date(), name?: string): string {
  const list = Array.isArray(events) ? events : [events];
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//school-digest//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...(name ? [`X-WR-CALNAME:${escape(name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"] : []),
    ...list.flatMap((e) => vevent(e, timeZone, now)),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
