// Ingest + digest for one day, shared by the CLI and the web app.

import type { Config } from "./config.ts";
import { addDays } from "./dates.ts";
import { loadFromDir, loadFromImap, type Window } from "./ingest/sources.ts";
import { planCalendar } from "./calendar/plan.ts";
import { nextSchoolDay } from "./dates.ts";
import { renderDigest, subjectLine } from "./digest.ts";
import { extract } from "./extract.ts";
import { guard } from "./guard.ts";
import { digestView, emptyMemory, prune, remember, sourceMessages, type Memory } from "./memory.ts";
import type { DigestResult } from "./run.ts";
import type { SchoolMessage } from "./types.ts";

export interface MessageMeta {
  id: string;
  kind: SchoolMessage["kind"];
  sentAt: string;
  from: string;
  subject: string;
}

/** What gets stored per day. Message bodies are not kept, only who sent what. */
export interface DigestRecord extends DigestResult {
  createdAt: string;
  /** The emails read in this run. */
  messages: MessageMeta[];
  /** Titles of every email an item points at, including ones read on earlier days. */
  sources?: Record<string, string>;
  /** French for each visible English text, for French-speaking families. */
  fr?: Record<string, string>;
}

/** With an empty memory, read this far back so announcements made earlier are not missed. */
export const FIRST_RUN_DAYS = 31;
/** How far ahead "Coming up" looks. */
export const HORIZON_DAYS = 21;

export function windowFor(digestDate: string, days: number, timeZone: string): Window {
  return { from: addDays(digestDate, -(Math.max(1, days) - 1)), to: digestDate, timeZone };
}

export interface Loaded {
  messages: SchoolMessage[];
  /** What was read, in words, for the page. */
  notes: string[];
}

const range = (w: Window) => (w.from === w.to ? w.from : `${w.from} to ${w.to}`);

export async function loadMessages(cfg: Config, window: Window, dir?: string): Promise<Loaded> {
  if (dir) {
    const messages = await loadFromDir(dir, window, cfg.senders);
    return { messages, notes: [`Read ${messages.length} school message(s) from ${dir} for ${range(window)}.`] };
  }
  if (!cfg.imap) throw new Error("No mail source: set IMAP_USER and IMAP_PASSWORD.");
  const r = await loadFromImap(cfg.imap, window, cfg.senders);
  // ClassDojo is mostly photos and has its own app, so it is left out unless asked for.
  if (!cfg.includeClassDojo) r.messages = r.messages.filter((m) => m.kind !== "classdojo");
  const filter = r.senderFilter
    ? cfg.senders.length
      ? `, ${r.messages.length} of them from school senders (${cfg.senders.join(", ")}) or ClassDojo`
      : ""
    : "";
  const notes = [`Searched "${cfg.imap.mailbox}" for ${range(window)}: ${r.scanned} email(s)${filter}.`];
  return { messages: r.messages, notes: [...notes, ...attachmentNotes(r.messages, cfg.backend === "gemini")] };
}

/** Attachments nobody could read. Photos and scans count as read when the model sees images. */
export function attachmentNotes(messages: SchoolMessage[], readsMedia = false): string[] {
  return messages.flatMap((m) =>
    (m.attachments ?? [])
      .filter((a) => !a.read && !(readsMedia && a.media))
      .map((a) => `Could not read the attachment "${a.name}" in "${m.subject || m.from}" (image, scan or unsupported format); check it yourself.`),
  );
}

export interface RunOptions {
  days?: number;
  dir?: string;
  /** What earlier runs remembered; empty on the first run. */
  memory?: Memory;
  /** Forget everything remembered and read the last month again, as on a first run. */
  startOver?: boolean;
  /** Days without school from the school calendar (holidays, closures). */
  noSchool?: (date: string) => boolean;
}

/**
 * Reads new mail, extracts from it, adds that to memory and builds the digest
 * from everything remembered. Returns the new memory for the caller to save.
 */
export async function runDigest(
  cfg: Config,
  digestDate: string,
  opts: RunOptions = {},
): Promise<{ record: DigestRecord; memory: Memory }> {
  const tz = cfg.family.timeZone;
  const before = opts.startOver ? emptyMemory() : (opts.memory ?? emptyMemory());
  const asked = Math.max(1, opts.days ?? 1);
  const firstRun = before.processed.length === 0;
  const days = firstRun ? Math.max(asked, FIRST_RUN_DAYS) : asked;

  const loaded = await loadMessages(cfg, windowFor(digestDate, days, tz), opts.dir);
  const seen = new Set(before.processed);
  const messages = loaded.messages.filter((m) => !seen.has(m.id));
  const notes = [...loaded.notes];
  if (days > asked) notes.unshift(`First run: read the last ${days} days to build up memory.`);
  const skipped = loaded.messages.length - messages.length;
  if (skipped) notes.push(`${messages.length} new, ${skipped} already read on an earlier run.`);

  const raw = await extract(digestDate, cfg.family, messages, {
    backend: cfg.backend,
    model: cfg.model,
    known: before.calendar.map(({ date, topic, child }) => ({ date, topic, child })),
  });
  const { extraction: fresh, notes: guardNotes } = guard(raw, messages, tz);
  const memory = prune(remember(before, fresh, messages, new Date()), digestDate, tz);

  const extraction = digestView(memory, fresh);
  const known = new Map([...sourceMessages(memory), ...messages].map((m) => [m.id, m]));
  const calendarPlan = planCalendar(extraction.calendar, []);
  const tomorrow = nextSchoolDay(digestDate, opts.noSchool);
  const input = { digestDate, tomorrow, extraction, messages: [...known.values()], calendarPlan, horizonDays: HORIZON_DAYS, readCount: messages.length };
  const record: DigestRecord = {
    digestDate,
    tomorrow,
    calendarPlan,
    extraction,
    subject: subjectLine(input),
    text: renderDigest(input),
    notes: [...notes, ...guardNotes],
    createdAt: new Date().toISOString(),
    messages: messages.map(({ id, kind, sentAt, from, subject }) => ({ id, kind, sentAt, from, subject })),
    sources: Object.fromEntries([...known.values()].map((m) => [m.id, m.subject || m.from])),
  };
  return { record, memory };
}
