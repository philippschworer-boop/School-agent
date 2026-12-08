export type SourceKind = "email" | "classdojo";

/** One school message, normalised from whatever channel it arrived on. */
export interface SchoolMessage {
  /** Stable id: the email Message-ID when there is one, else a content hash. */
  id: string;
  kind: SourceKind;
  /** ISO timestamp the message was sent (used to resolve "tomorrow"). */
  sentAt: string;
  from: string;
  subject: string;
  /** Plain-text body, quotes and signatures trimmed, followed by the text of readable attachments. */
  body: string;
  /** Attachments found on the message, and whether their text could be read. */
  attachments?: { name: string; read: boolean; media?: boolean }[];
  /**
   * Photos and scanned PDFs with no text, kept as bytes so a model that reads
   * images (Gemini) can see them. Never saved: only used during one run.
   */
  media?: MessageMedia[];
}

export interface MessageMedia {
  name: string;
  mimeType: string;
  /** base64 */
  data: string;
}

export interface Child {
  name: string;
  /** Class, year or teacher names that identify this child's messages. */
  aliases: string[];
}

export interface FamilyContext {
  timeZone: string;
  children: Child[];
  /** The family's own routines in plain words, e.g. what changes on a birthday. */
  rules?: string;
}
