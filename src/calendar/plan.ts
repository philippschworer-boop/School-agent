// Turns calendar proposals into a create/update/skip plan against what is
// already on the calendar. Pure: no network. The plan is printed in the digest
// as a dry run; nothing writes to a calendar in this version.
//
// Guardrails (from the build plan):
//  1. Managed events carry MANAGED_TAG and a stable key, and only those are ever updated.
//  2. Upsert by date + topic: same key, or same date and a similar topic, updates; otherwise create.
//  3. Ambiguous items never get here: guard.ts moves them to needs_confirmation.

import { createHash } from "node:crypto";
import type { CalendarProposal } from "../schema.ts";

export const MANAGED_TAG = "[School Agent]";

export interface ExistingEvent {
  id: string;
  date: string; // YYYY-MM-DD of the start
  summary: string;
  description: string;
  /** Our key, if the event was created by this agent (Google: extendedProperties.private.schoolAgentKey). */
  managedKey?: string;
}

export interface EventDraft {
  key: string;
  summary: string;
  description: string;
  date: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
}

export type PlanStep =
  | { action: "create"; draft: EventDraft; proposal: CalendarProposal }
  | { action: "update"; eventId: string; draft: EventDraft; proposal: CalendarProposal; changed: string[] }
  | { action: "unchanged"; eventId: string; proposal: CalendarProposal }
  | { action: "skip"; reason: string; eventId?: string; proposal: CalendarProposal };

const STOP = new Set(["the", "a", "an", "and", "for", "to", "of", "day", "on", "in", "year", "class"]);
const tokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/\[school agent\]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((t) => t.length > 1 && !STOP.has(t)),
  );

/** Share of the shorter title's words that also appear in the longer one. */
export function topicSimilarity(a: string, b: string): number {
  const x = tokens(a);
  const y = tokens(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const t of x) if (y.has(t)) both++;
  return both / Math.min(x.size, y.size);
}

export function eventKey(p: Pick<CalendarProposal, "date" | "topic" | "child">): string {
  const topic = [...tokens(p.topic)].sort().join(" ");
  return createHash("sha256").update(`${p.date}|${(p.child ?? "").toLowerCase()}|${topic}`).digest("hex").slice(0, 16);
}

export function draftFor(p: CalendarProposal): EventDraft {
  if (!p.date) throw new Error(`Proposal "${p.topic}" has no date; it should have been surfaced, not scheduled.`);
  const who = p.child ? `${p.child}: ` : "";
  return {
    key: eventKey(p),
    summary: `${who}${p.topic}`,
    description: `${p.notes}\n\n"${p.quote}"\n\n${MANAGED_TAG} source ${p.source}. Edits here may be overwritten; delete the tag to take ownership.`,
    date: p.date,
    allDay: p.all_day,
    startTime: p.all_day ? null : p.start_time,
    endTime: p.all_day ? null : p.end_time,
    location: p.location,
  };
}

const isManaged = (e: ExistingEvent) => Boolean(e.managedKey) || e.description.includes(MANAGED_TAG);

export function planCalendar(proposals: CalendarProposal[], existing: ExistingEvent[], similarity = 0.6): PlanStep[] {
  return proposals.map((proposal): PlanStep => {
    if (!proposal.date || proposal.date_certainty === "unclear") {
      return { action: "skip", reason: "no reliable date", proposal };
    }
    const draft = draftFor(proposal);
    const sameDay = existing.filter((e) => e.date === draft.date);

    const byKey = existing.find((e) => e.managedKey === draft.key);
    const managedMatch =
      byKey ?? sameDay.find((e) => isManaged(e) && topicSimilarity(e.summary, draft.summary) >= similarity);
    if (managedMatch) {
      const changed: string[] = [];
      if (managedMatch.summary !== draft.summary) changed.push("title");
      if (managedMatch.description !== draft.description) changed.push("notes");
      return changed.length
        ? { action: "update", eventId: managedMatch.id, draft, proposal, changed }
        : { action: "unchanged", eventId: managedMatch.id, proposal };
    }

    const theirs = sameDay.find((e) => !isManaged(e) && topicSimilarity(e.summary, draft.summary) >= similarity);
    if (theirs) {
      return {
        action: "skip",
        reason: `already on the calendar as "${theirs.summary}", which the agent did not create`,
        eventId: theirs.id,
        proposal,
      };
    }
    return { action: "create", draft, proposal };
  });
}
