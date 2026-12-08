import { planCalendar, type ExistingEvent, type PlanStep } from "./calendar/plan.ts";
import { nextSchoolDay } from "./dates.ts";
import { renderDigest, subjectLine } from "./digest.ts";
import { extract, type ExtractOptions } from "./extract.ts";
import { guard } from "./guard.ts";
import type { Extraction } from "./schema.ts";
import type { FamilyContext, SchoolMessage } from "./types.ts";

export interface DigestResult {
  digestDate: string;
  tomorrow: string;
  calendarPlan: PlanStep[];
  subject: string;
  text: string;
  extraction: Extraction;
  notes: string[];
}

/** The whole read-only pipeline after ingestion: extract, guard, plan, render. */
export async function buildDigest(
  digestDate: string,
  family: FamilyContext,
  messages: SchoolMessage[],
  opts: ExtractOptions & { existingEvents?: ExistingEvent[] } = {},
): Promise<DigestResult> {
  const raw = await extract(digestDate, family, messages, opts);
  const { extraction, notes } = guard(raw, messages, family.timeZone);
  const calendarPlan = planCalendar(extraction.calendar, opts.existingEvents ?? []);
  const input = { digestDate, tomorrow: nextSchoolDay(digestDate), extraction, messages, calendarPlan };
  const { messages: _m, ...rest } = input;
  return { ...rest, subject: subjectLine(input), text: renderDigest(input), notes };
}
