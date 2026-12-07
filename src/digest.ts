import { usefulNotes } from "./notes.ts";
import { addDays, pretty, weekday } from "./dates.ts";
import type { PlanStep } from "./calendar/plan.ts";
import type { Extraction, PrepItem } from "./schema.ts";
import type { SchoolMessage } from "./types.ts";

export interface DigestInput {
  digestDate: string;
  tomorrow: string;
  extraction: Extraction;
  messages: SchoolMessage[];
  calendarPlan: PlanStep[];
  /** How far ahead "Coming up" looks, in days. */
  horizonDays?: number;
  /** Emails read in this run, when `messages` also holds remembered ones. */
  readCount?: number;
}

const VERB: Record<PrepItem["category"], string> = {
  bring: "Bring",
  wear: "Wear",
  sign: "Sign",
  pay: "Pay",
  do: "Do",
  deadline: "Reply",
  other: "Note",
};

function prepLine(p: PrepItem): string {
  const time = p.due_time ? ` by ${p.due_time}` : "";
  return `[ ] ${VERB[p.category]}: ${p.what}${time}${p.link ? ` ${p.link}` : ""}`;
}

const who = (child: string | null) => (child ? `${child}: ` : "");

function byChild<T extends { child: string | null }>(items: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = item.child ?? "Everyone";
    groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  return new Map([...groups].sort(([a], [b]) => (a === "Everyone" ? 1 : b === "Everyone" ? -1 : a.localeCompare(b))));
}

export function subjectLine(input: DigestInput): string {
  const n = input.extraction.prep.filter((p) => p.due_date === input.tomorrow).length;
  const q = input.extraction.needs_confirmation.length;
  const parts = [`${n} thing${n === 1 ? "" : "s"} for ${weekday(input.tomorrow)}`];
  if (q) parts.push(`${q} question${q === 1 ? "" : "s"}`);
  return `School: ${parts.join(", ")}`;
}

export function renderDigest(input: DigestInput): string {
  const { extraction: x, tomorrow, digestDate } = input;
  const horizon = addDays(digestDate, input.horizonDays ?? 14);
  const src = new Map(input.messages.map((m) => [m.id, m]));
  const cite = (id: string) => {
    const m = src.get(id);
    if (!m) return id;
    const title = m.subject || m.from;
    return m.kind === "classdojo" && !/classdojo/i.test(title) ? `ClassDojo: ${title}` : title;
  };

  const out: string[] = [];
  const n = input.readCount ?? input.messages.length;
  out.push(`School digest for ${pretty(digestDate)} (${n} new message${n === 1 ? "" : "s"})`);

  // 1. Tomorrow
  const tomorrowItems = x.prep.filter((p) => p.due_date === tomorrow);
  const tomorrowEvents = x.calendar.filter((c) => c.date === tomorrow);
  out.push("", `TOMORROW, ${pretty(tomorrow).toUpperCase()}`);
  for (const c of tomorrowEvents) {
    const time = c.all_day ? "" : ` ${c.start_time}${c.end_time ? `-${c.end_time}` : ""}`;
    out.push(`* ${who(c.child)}${c.topic}${time}${c.location ? `, ${c.location}` : ""}${usefulNotes(c.topic, c.notes) ? `: ${usefulNotes(c.topic, c.notes)}` : ""}`);
  }
  if (tomorrowItems.length === 0) {
    out.push(tomorrowEvents.length ? "Nothing extra to bring or do." : "Nothing special planned and nothing extra to prepare.");
  }
  for (const [child, items] of byChild(tomorrowItems)) {
    out.push(`${child}:`);
    for (const p of items) out.push(`  ${prepLine(p)}`);
  }

  // 2. Questions
  if (x.needs_confirmation.length) {
    out.push("", "NEEDS YOUR ANSWER (not scheduled)");
    for (const c of x.needs_confirmation) {
      out.push(`- ${who(c.child)}${c.question}${c.link ? ` ${c.link}` : ""}`, `    "${c.quote}" (${cite(c.source)})`);
    }
  }

  // 3. Coming up
  const later = x.prep.filter((p) => p.due_date && p.due_date > tomorrow && p.due_date <= horizon);
  const events = x.calendar.filter((c) => c.date && c.date > tomorrow && c.date <= horizon);
  if (later.length || events.length) {
    out.push("", "COMING UP");
    const rows = [
      ...later.map((p) => ({ date: p.due_date!, text: `${who(p.child)}${VERB[p.category]}: ${p.what}${p.link ? ` ${p.link}` : ""}` })),
      ...events.map((c) => ({
        date: c.date!,
        text: `${who(c.child)}${c.topic}${c.all_day ? "" : ` ${c.start_time}${c.end_time ? `-${c.end_time}` : ""}`}`,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    for (const r of rows) out.push(`- ${pretty(r.date)}: ${r.text}`);
  }

  // 4. Today
  if (x.today.length) {
    out.push("", "TODAY");
    for (const t of x.today) out.push(`- ${who(t.child)}${t.summary}`);
  }

  // 5. Calendar (dry run)
  const plan = input.calendarPlan.filter((s) => s.action !== "unchanged");
  if (plan.length) {
    out.push("", "CALENDAR (dry run, nothing was written)");
    for (const s of plan) {
      const label = `${s.proposal.date ? pretty(s.proposal.date) : "?"} ${who(s.proposal.child)}${s.proposal.topic}`;
      if (s.action === "create") out.push(`- would add: ${label}`);
      else if (s.action === "update") out.push(`- would update: ${label} (${s.changed.join(", ")})`);
      else if (s.action === "skip") out.push(`- left alone: ${label}, ${s.reason}`);
    }
  }

  return out.join("\n") + "\n";
}
