import { createHash } from "node:crypto";
import { simpleParser, type Attachment, type ParsedMail } from "mailparser";
import { extractText, getDocumentProxy } from "unpdf";
import type { SchoolMessage, SourceKind } from "../types.ts";

export const MAX_BODY_CHARS = 12_000;
export const MAX_ATTACHMENT_CHARS = 15_000;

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
    // Keep link targets: a shared doc or sign-up sheet is often the point of the email.
    .replace(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const text = label.replace(/<[^>]+>/g, "").trim();
      return /^https?:/i.test(href) && !text.includes(href) ? `${text} (${href})` : text || href;
    })
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

/** http(s) links in an HTML body, with their visible text, without unsubscribe and tracking-pixel noise. */
export function htmlLinks(html: string): { text: string; href: string }[] {
  const out: { text: string; href: string }[] = [];
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].replace(/&amp;/g, "&").trim();
    const text = m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (!/^https?:\/\//i.test(href) || /unsubscribe|afmeld/i.test(href + text)) continue;
    if (!out.some((o) => o.href === href)) out.push({ text, href });
  }
  return out.slice(0, 20);
}

export function fromParsed(mail: ParsedMail): SchoolMessage {
  const from = mail.from?.text ?? "";
  const subject = mail.subject ?? "";
  const html = typeof mail.html === "string" ? mail.html : "";
  const raw = mail.text?.trim() ? mail.text : htmlToText(html);
  let body = cleanBody(raw);
  // Plain-text parts often drop link targets ("click here"); add the ones only the HTML has.
  const missing = htmlLinks(html).filter((l) => !body.includes(l.href));
  if (missing.length) body += `\n\nLinks in this email:\n${missing.map((l) => `- ${l.text || "link"}: ${l.href}`).join("\n")}`;
  const sentAt = (mail.date ?? new Date(0)).toISOString();
  return { id: stableId(mail.messageId, from, sentAt, body), kind: detectKind(from, subject, body), sentAt, from, subject, body };
}

/** Text of a PDF or plain-text attachment; null when there is none to read (images, scans, other formats). */
export async function attachmentText(a: Pick<Attachment, "content" | "contentType" | "filename">): Promise<string | null> {
  const type = a.contentType.toLowerCase();
  const name = (a.filename ?? "").toLowerCase();
  let text = "";
  if (type === "application/pdf" || name.endsWith(".pdf")) {
    const pdf = await getDocumentProxy(new Uint8Array(a.content));
    text = (await extractText(pdf, { mergePages: true })).text;
  } else if (type.startsWith("text/plain") || type === "text/csv" || /\.(txt|csv)$/.test(name)) {
    text = a.content.toString("utf8");
  } else {
    return null;
  }
  text = text.replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return text ? text.slice(0, MAX_ATTACHMENT_CHARS) : null;
}

export const MAX_MEDIA_BYTES = 6_000_000;
export const MAX_MEDIA_TOTAL = 12_000_000;
const IMAGE_TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif",
};

/** The type to send a photo or scanned PDF as, or null when it is neither. */
export function mediaType(a: Pick<Attachment, "contentType" | "filename">): string | null {
  const type = a.contentType.toLowerCase();
  const ext = (a.filename ?? "").toLowerCase().split(".").pop() ?? "";
  if (type === "application/pdf" || ext === "pdf") return "application/pdf";
  if (Object.values(IMAGE_TYPES).includes(type)) return type;
  if (type === "image/jpg") return "image/jpeg";
  return IMAGE_TYPES[ext] ?? null;
}

/** Inline logos and signature images are not attachments anyone sent on purpose. */
const isDecoration = (a: Attachment) => a.related || (a.contentDisposition === "inline" && a.contentType.startsWith("image/"));

export async function parseRawEmail(source: Buffer | string): Promise<SchoolMessage> {
  const mail = await simpleParser(source);
  const msg = fromParsed(mail);
  const found = (mail.attachments ?? []).filter((a) => !isDecoration(a));
  if (found.length === 0) return msg;
  const parts: string[] = [];
  msg.attachments = [];
  let mediaBytes = 0;
  for (const a of found) {
    const name = a.filename ?? a.contentType;
    const text = await attachmentText(a).catch(() => null);
    if (text) parts.push(`--- Attachment: ${name} ---\n${text}`);
    const type = text ? null : mediaType(a);
    const fits = type !== null && a.content.length <= MAX_MEDIA_BYTES && mediaBytes + a.content.length <= MAX_MEDIA_TOTAL;
    if (fits) {
      mediaBytes += a.content.length;
      (msg.media ??= []).push({ name, mimeType: type, data: a.content.toString("base64") });
    }
    msg.attachments.push({ name, read: text !== null, ...(fits ? { media: true } : {}) });
  }
  msg.body = [msg.body, ...parts].filter(Boolean).join("\n\n");
  return msg;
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
