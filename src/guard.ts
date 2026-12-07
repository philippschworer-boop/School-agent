// Deterministic checks on what the model returned. The model is asked to
// follow these rules; this file makes sure they hold even when it doesn't.

import { addDays, isIsoDate, localDate } from "./dates.ts";
import type { Extraction, NeedsConfirmation } from "./schema.ts";
import type { SchoolMessage } from "./types.ts";

export interface GuardReport {
  extraction: Extraction;
  /** Human-readable notes on what was changed, for the debug log. */
  notes: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function guard(raw: Extraction, messages: SchoolMessage[], timeZone: string): GuardReport {
  const notes: string[] = [];
  const byId = new Map(messages.map((m) => [m.id, m]));
  const known = (source: string, what: string) => {
    if (byId.has(source)) return true;
    notes.push(`Dropped ${what}: cites unknown source "${source}".`);
    return false;
  };
  // A date before the message was sent is almost always a mis-resolved weekday.
  const plausible = (date: string | null, source: string) => {
    if (date === null) return true;
    if (!isIsoDate(date)) return false;
    const sent = byId.get(source);
    return !sent || date >= addDays(localDate(sent.sentAt, timeZone), -1);
  };

  // A link must appear in the email it cites: never show an address the model made up.
  const checkLink = <T extends { link?: string | null; source: string }>(item: T, what: string) => {
    if (!item.link) return;
    const body = byId.get(item.source)?.body ?? "";
    if (!/^https?:\/\//i.test(item.link) || !body.includes(item.link)) {
      notes.push(`Removed a link on ${what}: not found in its email.`);
      item.link = null;
    }
  };

  const confirmations: NeedsConfirmation[] = raw.needs_confirmation.filter((c) => known(c.source, "question")).map((c) => ({ ...c }));
  for (const c of confirmations) checkLink(c, "a question");
  const askAbout = (source: string, quote: string, child: string | null, question: string, why: string, link?: string | null) => {
    const same = confirmations.find((c) => c.source === source && norm(c.quote) === norm(quote));
    if (same) {
      if (!same.link && link) same.link = link;
      return;
    }
    confirmations.push({ question, why, child, source, quote, link: link ?? null });
  };

  const seenPrep = new Set<string>();
  const prep = raw.prep.map((p) => ({ ...p })).filter((p) => {
    if (!known(p.source, `prep "${p.what}"`)) return false;
    checkLink(p, `"${p.what}"`);
    if (p.date_certainty === "unclear" || !plausible(p.due_date, p.source)) {
      const hadDate = p.due_date !== null;
      if (p.due_date) notes.push(`Cleared doubtful date ${p.due_date} on "${p.what}".`);
      p.due_date = null;
      p.due_time = null;
      p.date_certainty = "unclear";
      // A task done on a web page (fill in a shared doc) is shown under its link; asking "by when" adds nothing.
      // Undated to-dos are listed under Things to act on. Ask only when we threw away a date the model gave,
      // since then there is a real day the parent may need to check.
      if (!p.link && hadDate) askAbout(p.source, p.quote, p.child, `When is "${p.what}" needed?`, "The message does not give a clear date.");
    }
    const key = `${norm(p.child ?? "")}|${norm(p.what)}|${p.due_date}`;
    if (seenPrep.has(key)) return false;
    seenPrep.add(key);
    return true;
  });

  const seenCal = new Set<string>();
  const calendar = raw.calendar.map((c) => ({ ...c })).filter((c) => {
    if (!known(c.source, `calendar "${c.topic}"`)) return false;
    checkLink(c, `"${c.topic}"`);
    // Ambiguous items are surfaced, never scheduled.
    if (c.date === null || c.date_certainty === "unclear" || !plausible(c.date, c.source)) {
      notes.push(`Moved "${c.topic}" from calendar to questions: no reliable date.`);
      askAbout(c.source, c.quote, c.child, `What date is "${c.topic}"?`, "The message does not give a clear date.", c.link);
      return false;
    }
    if (c.all_day) {
      c.start_time = null;
      c.end_time = null;
    } else if (!c.start_time) {
      c.all_day = true;
      c.end_time = null;
    }
    const key = `${c.date}|${norm(c.topic)}`;
    if (seenCal.has(key)) return false;
    seenCal.add(key);
    return true;
  });

  return {
    extraction: {
      today: raw.today.filter((t) => known(t.source, "recap line")),
      prep,
      calendar,
      needs_confirmation: confirmations,
      ignored_sources: raw.ignored_sources.filter((s) => byId.has(s)),
    },
    notes,
  };
}
