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

/**
 * An event's note that only repeats a to-do for the same day ("Bring back the
 * library books" next to "Pack the library books") is dropped: the to-do,
 * which can be ticked, is enough.
 */
export function withoutRepeats<X extends { calendar: CalendarProposal[]; prep: PrepItem[] }>(x: X): X {
  return {
    ...x,
    calendar: x.calendar.map((c) => {
      if (!c.notes || !c.date) return c;
      const repeats = x.prep.some(
        (p) => p.due_date === c.date && (!p.child || !c.child || p.child === c.child) && topicSimilarity(p.what, c.notes) >= 0.5,
      );
      return repeats ? { ...c, notes: "" } : c;
    }),
  };
}
