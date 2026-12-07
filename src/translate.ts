// The digest is extracted in English. After each run the visible texts are
// translated to French once, so French-speaking families read the same
// digest in French. The translations travel with the digest.

import { geminiJson, GeminiError, type GeminiOptions } from "./gemini.ts";
import type { DigestRecord } from "./pipeline.ts";

export type Lang = "en" | "fr";

/** Every text a family reads, without duplicates. */
export function visibleTexts(record: Pick<DigestRecord, "extraction">): string[] {
  const x = record.extraction;
  const all = [
    ...x.prep.map((p) => p.what),
    ...x.calendar.flatMap((c) => [c.topic, c.notes]),
    ...x.needs_confirmation.map((c) => c.question),
    ...x.today.map((t) => t.summary),
  ];
  return [...new Set(all.map((t) => t?.trim()).filter((t): t is string => Boolean(t)))];
}

const SYSTEM = `You translate short notes from a school app for parents from English to French.
Keep each note short and natural, in the tone a parent would use on a note on the fridge ("Apporter les bottes et un bonnet chaud").
Keep names of people, places and the class mascot unchanged. Keep times, dates and links exactly as they are.
Answer with the translations in the same order as the input, one for each.`;

export async function translateToFrench(texts: string[], opts: GeminiOptions = {}): Promise<Record<string, string>> {
  if (texts.length === 0) return {};
  const schema = { type: "object", properties: { fr: { type: "array", items: { type: "string" } } }, required: ["fr"] };
  const parse = (text: string | undefined): string[] => {
    const fr = (JSON.parse(text ?? "{}") as { fr?: unknown }).fr;
    if (!Array.isArray(fr) || fr.length !== texts.length || fr.some((t) => typeof t !== "string")) {
      throw new GeminiError("The French translation did not match the texts.");
    }
    return fr as string[];
  };
  const fr = await geminiJson(SYSTEM, JSON.stringify(texts), schema, parse, opts);
  return Object.fromEntries(texts.map((t, i) => [t, fr[i].trim() || t]));
}

/** The English text of an item, for ids that must not change with the language. */
export const englishOf = (p: { what: string; en?: string }) => p.en ?? p.what;

/** The digest in a family's language. Untranslated texts stay in English. */
export function localize<T extends Pick<DigestRecord, "extraction"> & { fr?: Record<string, string> }>(record: T, lang: Lang): T {
  if (lang === "en" || !record.fr) return record;
  const fr = record.fr;
  const t = (s: string) => fr[s.trim()] ?? s;
  const x = record.extraction;
  return {
    ...record,
    extraction: {
      ...x,
      // `en` keeps the English text: ticks are keyed on it, so they survive a language switch.
      prep: x.prep.map((p) => ({ ...p, what: t(p.what), en: p.what })),
      calendar: x.calendar.map((c) => ({ ...c, topic: t(c.topic), notes: c.notes ? t(c.notes) : c.notes })),
      needs_confirmation: x.needs_confirmation.map((c) => ({ ...c, question: t(c.question) })),
      today: x.today.map((i) => ({ ...i, summary: t(i.summary) })),
    },
  };
}
