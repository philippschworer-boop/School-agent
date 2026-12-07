import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImapFlow } from "imapflow";
import { addDays, localDate } from "../dates.ts";
import type { SchoolMessage } from "../types.ts";
import { isSchoolMessage, parseRawEmail } from "./normalize.ts";

export interface Window {
  /** Local dates (inclusive) whose messages go into this digest. */
  from: string;
  to: string;
  timeZone: string;
}

export const inWindow = (m: SchoolMessage, w: Window) => {
  const d = localDate(m.sentAt, w.timeZone);
  return d >= w.from && d <= w.to;
};

/** Reads every .eml file in a folder. Used for tests and for drop-folder bridges. */
export async function loadFromDir(dir: string, w: Window, senders: string[]): Promise<SchoolMessage[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith(".eml")).sort();
  const all = await Promise.all(files.map(async (f) => parseRawEmail(await readFile(join(dir, f)))));
  return finalize(all, w, senders);
}

export interface ImapConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  /** Mailbox or Gmail label, e.g. "INBOX" or "School". */
  mailbox: string;
}

/** Read-only: opens the mailbox without marking anything as seen. */
export async function loadFromImap(cfg: ImapConfig, w: Window, senders: string[]): Promise<SchoolMessage[]> {
  try {
    return await readImap(cfg, w, senders);
  } catch (e) {
    throw new Error(imapErrorMessage(e, cfg));
  }
}

/** imapflow reports most server refusals as a bare "Command failed"; name the real cause. */
export function imapErrorMessage(e: unknown, cfg: Pick<ImapConfig, "host" | "mailbox">): string {
  const err = (e ?? {}) as {
    message?: string;
    authenticationFailed?: boolean;
    serverResponseCode?: string;
    responseText?: string;
    mailboxMissing?: boolean;
    code?: string;
  };
  const server = err.responseText ? ` Gmail said: "${err.responseText}".` : "";
  if (err.authenticationFailed || err.serverResponseCode === "AUTHENTICATIONFAILED") {
    return `Mail login failed for ${cfg.host}.${server} Check IMAP_USER and IMAP_PASSWORD in Vercel: IMAP_PASSWORD must be a Google app password (16 letters), and the project must be redeployed after changing it.`;
  }
  if (err.mailboxMissing || err.serverResponseCode === "NONEXISTENT") {
    return `Mailbox "${cfg.mailbox}" was not found.${server} Set IMAP_MAILBOX to INBOX or an existing Gmail label.`;
  }
  if (err.code === "ENOTFOUND" || err.code === "ECONNREFUSED" || err.code === "ETIMEDOUT") {
    return `Could not reach the mail server ${cfg.host} (${err.code}).`;
  }
  const base = err.message ?? String(e);
  const extra = [err.serverResponseCode, err.responseText].filter(Boolean).join(": ");
  return `Mail error: ${base}${extra ? ` (${extra})` : ""}`;
}

async function readImap(cfg: ImapConfig, w: Window, senders: string[]): Promise<SchoolMessage[]> {
  const client = new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: true,
    auth: { user: cfg.user, pass: cfg.password },
    logger: false,
  });
  await client.connect();
  const out: SchoolMessage[] = [];
  try {
    const lock = await client.getMailboxLock(cfg.mailbox, { readOnly: true });
    try {
      // IMAP SINCE is date-only and server-zoned; widen by a day and filter locally.
      const since = new Date(`${addDays(w.from, -1)}T00:00:00Z`);
      for await (const msg of client.fetch({ since }, { source: true }, { uid: true })) {
        if (msg.source) out.push(await parseRawEmail(msg.source));
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout();
  }
  return finalize(out, w, senders);
}

function finalize(all: SchoolMessage[], w: Window, senders: string[]): SchoolMessage[] {
  const seen = new Set<string>();
  return all
    .filter((m) => inWindow(m, w) && isSchoolMessage(m, senders) && m.body.length > 0)
    .filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
}
