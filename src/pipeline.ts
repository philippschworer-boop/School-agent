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

export async function loadMessages(cfg: Config, window: Window, dir?: string): Promise<SchoolMessage[]> {
  if (dir) return loadFromDir(dir, window, cfg.senders);
  if (cfg.imap) return loadFromImap(cfg.imap, window, cfg.senders);
  throw new Error("No mail source: set IMAP_USER and IMAP_PASSWORD.");
}

export async function runDigest(cfg: Config, digestDate: string, opts: { days?: number; dir?: string } = {}): Promise<DigestRecord> {
  const messages = await loadMessages(cfg, windowFor(digestDate, opts.days ?? 1, cfg.family.timeZone), opts.dir);
  const digest = await buildDigest(digestDate, cfg.family, messages, { backend: cfg.backend, model: cfg.model });
  return {
    ...digest,
    createdAt: new Date().toISOString(),
    messages: messages.map(({ id, kind, sentAt, from, subject }) => ({ id, kind, sentAt, from, subject })),
  };
}
