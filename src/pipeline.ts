// Ingest + digest for one day, shared by the CLI and the web app.

import type { Config } from "./config.ts";
import { addDays } from "./dates.ts";
import { loadFromDir, loadFromImap, type Window } from "./ingest/sources.ts";
import { buildDigest, type DigestResult } from "./run.ts";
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
  messages: MessageMeta[];
}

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
  const filter = r.senderFilter
    ? cfg.senders.length
      ? `, ${r.messages.length} of them from school senders (${cfg.senders.join(", ")}) or ClassDojo`
      : ""
    : "";
  const notes = [`Searched "${cfg.imap.mailbox}" for ${range(window)}: ${r.scanned} email(s)${filter}.`];
  return { messages: r.messages, notes: [...notes, ...attachmentNotes(r.messages)] };
}

export function attachmentNotes(messages: SchoolMessage[]): string[] {
  return messages.flatMap((m) =>
    (m.attachments ?? [])
      .filter((a) => !a.read)
      .map((a) => `Could not read the attachment "${a.name}" in "${m.subject || m.from}" (image, scan or unsupported format); check it yourself.`),
  );
}

export async function runDigest(cfg: Config, digestDate: string, opts: { days?: number; dir?: string } = {}): Promise<DigestRecord> {
  const { messages, notes } = await loadMessages(cfg, windowFor(digestDate, opts.days ?? 1, cfg.family.timeZone), opts.dir);
  const digest = await buildDigest(digestDate, cfg.family, messages, { backend: cfg.backend, model: cfg.model });
  return {
    ...digest,
    notes: [...notes, ...digest.notes],
    createdAt: new Date().toISOString(),
    messages: messages.map(({ id, kind, sentAt, from, subject }) => ({ id, kind, sentAt, from, subject })),
  };
}
