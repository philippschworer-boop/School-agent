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
    .filter((w) => w.length > 1 && !FILLER.has(w) && !/^\d+(st|nd|rd|th)?$/.test(w));

/** The event's note, or null when it only repeats the title ("Celebrating Eva's 4th birthday in class"). */
export function usefulNotes(topic: string, notes: string | null | undefined): string | null {
  if (!notes?.trim()) return null;
  const inTopic = new Set(words(topic));
  const fresh = words(notes).filter((w) => !inTopic.has(w));
  return fresh.length >= 2 ? notes.trim() : null;
}

/** A to-do as a plain sentence: "Wear red clothes" rather than "Wear: wear red clothes". */
export function sentence(what: string): string {
  const t = what.trim().replace(/\.$/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
