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
