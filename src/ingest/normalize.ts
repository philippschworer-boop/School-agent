import { createHash } from "node:crypto";
import { simpleParser, type ParsedMail } from "mailparser";
import type { SchoolMessage, SourceKind } from "../types.ts";

export const MAX_BODY_CHARS = 12_000;

/**
 * ClassDojo reaches the inbox three ways, all treated the same:
 *  1. ClassDojo's own notification emails (from *@classdojo.com).
 *  2. A forwarding rule that re-sends those to a dedicated inbox.
 *  3. A phone automation (iOS Shortcuts / MacroDroid) that emails the push text,
 *     with "ClassDojo" in the subject.
 */
export function detectKind(from: string, subject: string, body: string): SourceKind {
  if (/classdojo\.com/i.test(from)) return "classdojo";
  if (/\bclass\s?dojo\b/i.test(subject)) return "classdojo";
  if (/^[-\s]*(forwarded message|begin forwarded message)/im.test(body) && /classdojo\.com/i.test(body)) return "classdojo";
  return "email";
}

/** Drops reply quotes, signatures and mobile footers; keeps forwarded content. */
export function cleanBody(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").replace(/\u00a0/g, " ").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if (/^On .{5,200} wrote:\s*$/.test(line)) break; // start of quoted reply
    if (/^-- ?$/.test(line)) break; // signature delimiter
    if (/^(Sent from my (iPhone|iPad|Android)|Get Outlook for)/i.test(line)) break;
    if (/^>/.test(line)) continue;
    out.push(line);
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_BODY_CHARS);
}

function stableId(messageId: string | undefined, from: string, sentAt: string, body: string): string {
  const basis = messageId ?? `${from}|${sentAt}|${body.slice(0, 500)}`;
  return `m_${createHash("sha256").update(basis).digest("hex").slice(0, 10)}`;
}

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

export function fromParsed(mail: ParsedMail): SchoolMessage {
  const from = mail.from?.text ?? "";
  const subject = mail.subject ?? "";
  const raw = mail.text?.trim() ? mail.text : typeof mail.html === "string" ? htmlToText(mail.html) : "";
  const body = cleanBody(raw);
  const sentAt = (mail.date ?? new Date(0)).toISOString();
  return { id: stableId(mail.messageId, from, sentAt, body), kind: detectKind(from, subject, body), sentAt, from, subject, body };
}

export async function parseRawEmail(source: Buffer | string): Promise<SchoolMessage> {
  return fromParsed(await simpleParser(source));
}

/**
 * Whether a message is from the school. `senders` holds addresses or bare
 * domains ("school.example.org"); ClassDojo always counts.
 */
export function isSchoolMessage(m: SchoolMessage, senders: string[]): boolean {
  if (m.kind === "classdojo") return true;
  if (senders.length === 0) return true; // a dedicated inbox or label: everything in it is school mail
  const addr = (m.from.match(/<([^>]+)>/)?.[1] ?? m.from).toLowerCase().trim();
  return senders.some((s) => {
    const want = s.toLowerCase().trim();
    return want.includes("@") ? addr === want : addr.endsWith(`@${want}`) || addr.endsWith(`.${want}`);
  });
}
