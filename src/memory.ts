// What the agent remembers between runs: every dated item still ahead, the
// open questions, and which emails it has already read. Teachers often announce
// the next two weeks in one email, so a daily digest has to draw on all of it,
// not only on today's mail.

import { topicSimilarity } from "./calendar/plan.ts";
import { addDays, localDate } from "./dates.ts";
import { mergeTask, mergeTasks, sameTask } from "./notes.ts";
import type { CalendarProposal, Extraction, NeedsConfirmation, PrepItem } from "./schema.ts";
import type { SchoolMessage } from "./types.ts";

export interface SourceInfo {
  subject: string;
  from: string;
  sentAt: string;
  kind: SchoolMessage["kind"];
}

export interface Memory {
  version: 1;
  updatedAt: string;
  /** Ids of emails already read, so a later run doesn't read them again. */
  processed: string[];
  prep: PrepItem[];
  calendar: CalendarProposal[];
  questions: NeedsConfirmation[];
  /** Subject and sender of every email an item points at. */
  sources: Record<string, SourceInfo>;
}

export const emptyMemory = (): Memory => ({
  version: 1,
  updatedAt: "",
  processed: [],
  prep: [],
  calendar: [],
  questions: [],
  sources: {},
});

/** Items with no clear date, and open questions, are kept this long after their email. */
export const UNDATED_DAYS = 21;
const MAX_PROCESSED = 2000;

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const samePrep = (a: PrepItem, b: PrepItem) =>
  (a.child ?? "") === (b.child ?? "") && (norm(a.what) === norm(b.what) && a.due_date === b.due_date || sameTask(a, b));

const sameEvent = (a: CalendarProposal, b: CalendarProposal) =>
  (a.child ?? "") === (b.child ?? "") &&
  a.date === b.date &&
  (norm(a.topic) === norm(b.topic) || topicSimilarity(a.topic, b.topic) >= 0.6);

const sameQuestion = (a: NeedsConfirmation, b: NeedsConfirmation) =>
  a.source === b.source && norm(a.quote) === norm(b.quote);

/** Replaces a matching older item with the newer one, or adds it. */
function upsert<T extends { source: string }>(
  list: T[],
  item: T,
  same: (a: T, b: T) => boolean,
  sentAt: (id: string) => string,
  merge: (newer: T, older: T) => T = (newer) => newer,
): T[] {
  const i = list.findIndex((x) => same(x, item));
  if (i === -1) return [...list, item];
  // Keep what the newer email said, with anything the older one adds (a date, a link).
  if (sentAt(item.source) < sentAt(list[i].source)) return list.map((x, j) => (j === i ? merge(x, item) : x));
  return list.map((x, j) => (j === i ? merge(item, x) : x));
}

/** Adds one run's (already guarded) extraction to memory. Pure: returns a new Memory. */
export function remember(memory: Memory, extraction: Extraction, messages: SchoolMessage[], now: Date): Memory {
  const sources = { ...memory.sources };
  for (const m of messages) sources[m.id] = { subject: m.subject, from: m.from, sentAt: m.sentAt, kind: m.kind };
  const sentAt = (id: string) => sources[id]?.sentAt ?? "";

  let prep = memory.prep;
  let calendar = memory.calendar;
  // A moved event or to-do: the newest email wins, so drop what older emails said about the old date.
  for (const c of extraction.calendar) {
    if (!c.previous_date || c.previous_date === c.date) continue;
    const moved = (x: { child: string | null; source: string }, date: string | null, label: string) =>
      date === c.previous_date &&
      ((x.child ?? "") === (c.child ?? "") || !x.child || !c.child) &&
      sentAt(x.source) <= sentAt(c.source) &&
      (norm(label) === norm(c.topic) || topicSimilarity(label, c.topic) >= 0.5);
    calendar = calendar.filter((x) => !moved(x, x.date, x.topic));
    prep = prep.filter((x) => !moved(x, x.due_date, x.what));
  }
  for (const p of extraction.prep) {
    if (p.previous_date && p.previous_date !== p.due_date) {
      prep = prep.filter(
        (x) =>
          !(x.due_date === p.previous_date && sentAt(x.source) <= sentAt(p.source) &&
            (norm(x.what) === norm(p.what) || topicSimilarity(x.what, p.what) >= 0.6)),
      );
    }
  }
  for (const p of extraction.prep) prep = upsert(prep, p, samePrep, sentAt, mergeTask);
  prep = mergeTasks(prep);
  for (const c of extraction.calendar) calendar = upsert(calendar, c, sameEvent, sentAt);
  let questions = memory.questions;
  for (const q of extraction.needs_confirmation) questions = upsert(questions, q, sameQuestion, sentAt);

  const processed = [...new Set([...memory.processed, ...messages.map((m) => m.id)])].slice(-MAX_PROCESSED);
  return { version: 1, updatedAt: now.toISOString(), processed, prep, calendar, questions, sources };
}

/** Drops what is in the past, and undated things whose email is old. */
export function prune(memory: Memory, today: string, timeZone: string): Memory {
  const fresh = (source: string) => {
    const sent = memory.sources[source]?.sentAt;
    return !sent || localDate(sent, timeZone) >= addDays(today, -UNDATED_DAYS);
  };
  const prep = memory.prep.filter((p) => (p.due_date ? p.due_date >= today : fresh(p.source)));
  const calendar = memory.calendar.filter((c) => (c.date ? c.date >= today : fresh(c.source)));
  const questions = memory.questions.filter((q) => fresh(q.source));
  const used = new Set([...prep, ...calendar, ...questions].map((x) => x.source));
  const sources = Object.fromEntries(Object.entries(memory.sources).filter(([id]) => used.has(id)));
  return { ...memory, prep, calendar, questions, sources };
}

/** The extraction the digest shows: everything remembered, plus today's recap from this run. */
export function digestView(memory: Memory, fresh: Extraction): Extraction {
  return {
    today: fresh.today,
    prep: memory.prep,
    calendar: memory.calendar,
    needs_confirmation: memory.questions,
    ignored_sources: fresh.ignored_sources,
  };
}

/** Stand-ins for remembered emails, so the digest can name where an item came from. */
export function sourceMessages(memory: Memory): SchoolMessage[] {
  return Object.entries(memory.sources).map(([id, s]) => ({ id, ...s, body: "" }));
}
