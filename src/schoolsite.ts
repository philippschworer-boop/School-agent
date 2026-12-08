// The school's own website: the canteen menu (a PDF that changes every few
// weeks) and the school calendar with the holidays (a PDF per school year).
// Both are linked from the canteen page. They are read with Gemini only when
// the link changes, so this costs one page fetch on most evenings.

import { addDays } from "./dates.ts";
import { geminiJson, GeminiError, type GeminiOptions } from "./gemini.ts";
import type { SchoolInfo } from "./store.ts";

export const CANTEEN_PAGE = process.env.CANTEEN_URL || "https://lfph.dk/forside/kantine-menu/?lang=da";

/** The menu PDF and the calendar PDFs linked from the canteen page. */
export function findLinks(html: string, base = CANTEEN_PAGE): { menu: string | null; calendars: { url: string; startYear: number }[] } {
  const hrefs = [...html.matchAll(/href\s*=\s*["']([^"']+\.pdf)["']/gi)].map((m) => new URL(m[1].replace(/&amp;/g, "&"), base).href);
  const menu = hrefs.find((h) => /menu/i.test(h) && !/allerg/i.test(h)) ?? null;
  const calendars = hrefs.flatMap((url) => {
    const m = url.match(/calendrier[^/]*?(20\d\d)\D+(20\d\d)/i);
    return m ? [{ url, startYear: Number(m[1]) }] : [];
  });
  return { menu, calendars };
}

/** The calendar PDF for the school year a date falls in (school years start in August). */
export function calendarFor(calendars: { url: string; startYear: number }[], date: string): string | null {
  const [y, m] = date.split("-").map(Number);
  const startYear = m >= 8 ? y : y - 1;
  return calendars.find((c) => c.startYear === startYear)?.url ?? null;
}

/** Whether a date has no school, according to the calendar's breaks. */
export function noSchoolOn(info: SchoolInfo): (date: string) => boolean {
  const breaks = info.calendar?.breaks ?? [];
  return (date) => breaks.some((b) => b.from <= date && date <= b.to);
}

/** The break a date falls in, if any. */
export function breakOn(info: SchoolInfo, date: string) {
  return (info.calendar?.breaks ?? []).find((b) => b.from <= date && date <= b.to) ?? null;
}

/** Lunch for a day, as written in the menu. */
export function lunchOn(info: SchoolInfo, date: string): string | null {
  return info.menu?.days.find((d) => d.date === date)?.dishes ?? null;
}

const pdfPart = (bytes: ArrayBuffer) => ({ inlineData: { mimeType: "application/pdf", data: Buffer.from(bytes).toString("base64") } });

const MENU_PROMPT = `You read a French school canteen menu (a PDF) and list the lunch for each school day.
Give one entry per day that has a menu, with its date as YYYY-MM-DD and the dishes exactly as written, joined with ", " (for example "Fricadelles de volaille, pâtes, haricots blancs"). Leave out the "#" separators, prices, legends and statistics. Never invent a dish or a date.`;

const CALENDAR_PROMPT = `You read a French school's calendar for one school year (a PDF, often a grid of months) and list every period when pupils in maternelle have no school.
Include school holidays (vacances), days the school is closed (école fermée), public holidays, and days without pupils (journée pédagogique, pré-rentrée). Give each as a range from the first to the last day without school, both YYYY-MM-DD, with a short French label as written (for example "Vacances de Noël"). A single day has the same from and to. Weekends on their own are not breaks, but include the weekends inside a holiday period in its range.
Also give the first and last day of classes for pupils, or null if not shown. Never guess a date you cannot read.`;

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (school digest)" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.arrayBuffer();
}

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function readMenu(url: string, today: string, opts: GeminiOptions = {}): Promise<NonNullable<SchoolInfo["menu"]>> {
  const schema = {
    type: "object",
    properties: { days: { type: "array", items: { type: "object", properties: { date: { type: "string" }, dishes: { type: "string" } }, required: ["date", "dishes"] } } },
    required: ["days"],
  };
  const parse = (text: string | undefined) => {
    const days = ((JSON.parse(text ?? "{}") as { days?: unknown }).days ?? []) as { date?: unknown; dishes?: unknown }[];
    const ok = days.filter((d) => isDate(d.date) && typeof d.dishes === "string" && d.dishes.trim()).map((d) => ({ date: d.date as string, dishes: (d.dishes as string).trim() }));
    if (ok.length === 0) throw new GeminiError("No days found in the canteen menu.");
    return ok;
  };
  const bytes = await fetchBytes(url);
  const days = await geminiJson(MENU_PROMPT, [{ text: `Today is ${today}. Use it to pick the year of dates written without one.` }, pdfPart(bytes)], schema, parse, opts);
  return { source: url, fetchedAt: new Date().toISOString(), days };
}

export async function readCalendar(url: string, opts: GeminiOptions = {}): Promise<NonNullable<SchoolInfo["calendar"]>> {
  const range = { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, label: { type: "string" } }, required: ["from", "to", "label"] };
  const schema = {
    type: "object",
    properties: { breaks: { type: "array", items: range }, first_day: { type: ["string", "null"] }, last_day: { type: ["string", "null"] } },
    required: ["breaks"],
  };
  const parse = (text: string | undefined) => {
    const j = JSON.parse(text ?? "{}") as { breaks?: { from?: unknown; to?: unknown; label?: unknown }[]; first_day?: unknown; last_day?: unknown };
    const breaks = (j.breaks ?? [])
      .filter((b) => isDate(b.from) && isDate(b.to) && (b.from as string) <= (b.to as string))
      .map((b) => ({ from: b.from as string, to: b.to as string, label: String(b.label ?? "").trim() || "Vacances" }));
    if (breaks.length === 0) throw new GeminiError("No holidays found in the school calendar.");
    return { breaks, firstDay: isDate(j.first_day) ? j.first_day : null, lastDay: isDate(j.last_day) ? j.last_day : null };
  };
  const bytes = await fetchBytes(url);
  const out = await geminiJson(CALENDAR_PROMPT, [pdfPart(bytes)], schema, parse, opts);
  // Summer: from the day after the last day of classes to the day before the next year starts is not listed; leave it.
  return { source: url, fetchedAt: new Date().toISOString(), ...out };
}

/**
 * Brings the menu and calendar up to date. Never throws: the digest must not
 * fail because the school's website is down. Returns what changed, in words.
 */
export async function refreshSchoolInfo(info: SchoolInfo, today: string, opts: GeminiOptions = {}): Promise<{ info: SchoolInfo; notes: string[] }> {
  const notes: string[] = [];
  let next = info;
  let links: ReturnType<typeof findLinks>;
  try {
    const r = await fetch(CANTEEN_PAGE, { headers: { "User-Agent": "Mozilla/5.0 (school digest)" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    links = findLinks(await r.text());
  } catch (e) {
    console.error("Canteen page:", e instanceof Error ? e.message : e);
    return { info, notes };
  }
  const menuStale = !info.menu || info.menu.source !== links.menu || info.menu.fetchedAt.slice(0, 10) < addDays(today, -7);
  if (links.menu && menuStale) {
    try {
      const menu = await readMenu(links.menu, today, opts);
      next = { ...next, menu };
      notes.push(`Read the canteen menu: ${menu.days.length} days, ${menu.days[0].date} to ${menu.days[menu.days.length - 1].date}.`);
    } catch (e) {
      console.error("Canteen menu:", e instanceof Error ? e.message : e);
    }
  }
  const calendarUrl = calendarFor(links.calendars, today);
  if (calendarUrl && info.calendar?.source !== calendarUrl) {
    try {
      const calendar = await readCalendar(calendarUrl, opts);
      next = { ...next, calendar };
      notes.push(`Read the school calendar: ${calendar.breaks.length} holidays and closures.`);
    } catch (e) {
      console.error("School calendar:", e instanceof Error ? e.message : e);
    }
  }
  return { info: next, notes };
}
