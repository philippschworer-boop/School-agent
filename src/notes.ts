import { topicSimilarity } from "./calendar/plan.ts";
import type { CalendarProposal, PrepItem } from "./schema.ts";
const FILLER = new Set(
  "the a an in on at of for to and with is are be will this that his her their class celebrating celebrate celebration day today tomorrow event school children kids".split(" "),
);

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/'s\b/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !FILLER.has(w) && !/^\d+(st|nd|rd|th|e|er)$/.test(w));

/** The event's note, or null when it only repeats the title ("Celebrating Eva's 4th birthday in class"). */
export function usefulNotes(topic: string, notes: string | null | undefined, location?: string | null): string | null {
  // "Nothing extra to bring" is what an empty to-do list already says.
  const cleaned = (notes ?? "")
    .split(/[;.]/)
    .map((part) => part.trim())
    .filter((part) => part && !/\b(nothing|no)\b.*\b(bring|needed|prepare|extra)\b/i.test(part))
    .join("; ");
  if (!cleaned) return null;
  notes = cleaned;
  const inTopic = new Set(words(`${topic} ${location ?? ""}`));
  const fresh = words(notes).filter((w) => !inTopic.has(w));
  return fresh.length >= 2 ? notes.trim() : null;
}

/** A to-do as a plain sentence: "Wear red clothes" rather than "Wear: wear red clothes". */
export function sentence(what: string): string {
  const t = what.trim().replace(/\.$/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const linkKey = (url: string) => url.trim().replace(/^https?:\/\//, "").replace(/#.*$/, "").replace(/[?&]usp=[^&]*/, "").replace(/\/+$/, "").toLowerCase();

/**
 * Two to-dos that are the same task, as two emails (or one email read twice) worded it:
 * "Sign up to bring snacks for the Christmas breakfast" (Thu 17 Dec) and "Sign up via
 * the link to bring things to nibble for the Christmas breakfast" (no date). Same link,
 * or much the same words, on the same day or with one of the two undated.
 */
export function sameTask(a: PrepItem, b: PrepItem): boolean {
  if (a.child && b.child && a.child !== b.child) return false;
  if (a.due_date && b.due_date && a.due_date !== b.due_date) return false;
  if (a.link && b.link && linkKey(a.link) === linkKey(b.link)) return true;
  return topicSimilarity(a.what, b.what) >= (a.due_date === b.due_date ? 0.6 : 0.5);
}

/** One of two matching to-dos: `keep` with the date and link the other one adds. */
export function mergeTask(keep: PrepItem, other: PrepItem): PrepItem {
  return { ...keep, due_date: keep.due_date ?? other.due_date, link: keep.link ?? other.link ?? null };
}

/** Collapses to-dos that are the same task, keeping the dated one. */
export function mergeTasks(prep: PrepItem[]): PrepItem[] {
  const out: PrepItem[] = [];
  for (const p of prep) {
    const i = out.findIndex((q) => sameTask(q, p));
    if (i === -1) out.push(p);
    else out[i] = !out[i].due_date && p.due_date ? mergeTask(p, out[i]) : mergeTask(out[i], p);
  }
  return out;
}

/**
 * An event's note that only repeats a to-do for the same day ("Bring back the
 * library books" next to "Pack the library books") is dropped: the to-do,
 * which can be ticked, is enough.
 */
export function withoutRepeats<X extends { calendar: CalendarProposal[]; prep: PrepItem[] }>(x: X): X {
  const prep = mergeTasks(x.prep);
  return {
    ...x,
    prep,
    calendar: x.calendar.map((c) => {
      if (!c.notes || !c.date) return c;
      const repeats = prep.some(
        (p) => p.due_date === c.date && (!p.child || !c.child || p.child === c.child) && topicSimilarity(p.what, c.notes) >= 0.5,
      );
      return repeats ? { ...c, notes: "" } : c;
    }),
  };
}

/** "Monika away (morning)": a teacher or assistant away, shown as a quiet line. */
export function isStaffNote(c: { kind: string; topic: string }): boolean {
  return c.kind === "other" && /\b(away|absent|absente|replaced|remplacée?)\b/i.test(c.topic);
}
