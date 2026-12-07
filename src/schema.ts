// The one contract between the model and everything downstream.
//
// The model fills this in; code then decides what is safe to show, schedule,
// or ask about. Every item points back at the message it came from, and every
// date is either a resolved ISO date or explicitly null — never a guess.

import * as z from "zod/v4";

export const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("Calendar date as YYYY-MM-DD in the family's time zone.");

export const LocalTime = z
  .string()
  .regex(/^\d{2}:\d{2}$/)
  .describe("24-hour local time as HH:MM.");

export const SourceRef = z
  .string()
  .describe("The id of the input message this came from, exactly as given in the input.");

export const DateCertainty = z
  .enum(["explicit", "resolved_relative", "unclear"])
  .describe(
    "explicit: the message states the calendar date. " +
      "resolved_relative: the message says something like 'tomorrow' or 'next Friday' and it was resolved against the message's sent date. " +
      "unclear: the date cannot be pinned down without guessing.",
  );

export const PrepCategory = z.enum([
  "bring", // something to pack: library book, PE kit, costume, cake for the bake sale
  "wear", // what the child wears: own clothes day, sports kit, costume
  "sign", // a form, slip or consent to sign or return
  "pay", // money to send in or pay online
  "do", // homework, reading, practice, a task for the parent
  "deadline", // a reply-by or submit-by date without a physical item
  "other",
]);

export const TodayItem = z.object({
  child: z.string().nullable().describe("Child's name if the message is about one child; null if it applies to all."),
  summary: z.string().describe("One plain sentence about what happened or was announced."),
  source: SourceRef,
});

export const PrepItem = z.object({
  category: PrepCategory,
  what: z.string().describe("The action as a short, natural sentence a parent would write on a note, starting with the verb, e.g. 'Pack the library book', 'Wear red or a Christmas jumper, and a Christmas hat'. No child name, no category label, no date."),
  child: z.string().nullable(),
  due_date: IsoDate.nullable().describe("The day it is needed. null only when date_certainty is unclear."),
  due_time: LocalTime.nullable(),
  date_certainty: DateCertainty,
  previous_date: IsoDate.nullable()
    .optional()
    .describe("Only when this message moves something announced before (postponed, brought forward, changed day): the old date. null otherwise."),
  owner: z.enum(["parent", "child", "both"]).describe("Who has to act."),
  link: z
    .string()
    .nullable()
    .optional()
    .describe("A web address from the message that this item needs (a shared doc or sign-up sheet to fill in, a payment page), copied exactly. null if none."),
  source: SourceRef,
  quote: z.string().describe("The shortest exact phrase from the message that supports this item."),
});

export const CalendarProposal = z.object({
  topic: z
    .string()
    .describe("Short stable label for the event, e.g. 'Year 3 trip to the Science Museum'. Used for de-duplication."),
  kind: z.enum(["trip", "dress_up_day", "return_item", "form_deadline", "payment_deadline", "event", "closure", "other"]),
  child: z.string().nullable(),
  date: IsoDate.nullable(),
  all_day: z.boolean(),
  start_time: LocalTime.nullable(),
  end_time: LocalTime.nullable(),
  location: z.string().nullable(),
  notes: z.string().describe("One short sentence on what the day looks like beyond the topic, time and place (what the children do, morning or afternoon, what to wear or bring). Empty string when the message says nothing more."),
  link: z
    .string()
    .nullable()
    .optional()
    .describe("A web address from the message that this item needs (a shared doc or sign-up sheet to fill in, a payment page), copied exactly. null if none."),
  date_certainty: DateCertainty,
  previous_date: IsoDate.nullable()
    .optional()
    .describe("Only when this message moves something announced before (postponed, brought forward, changed day): the old date. null otherwise."),
  source: SourceRef,
  quote: z.string(),
});

export const NeedsConfirmation = z.object({
  question: z
    .string()
    .describe("What the parent must clarify, phrased as a question, e.g. 'Which Friday is the cake sale?'"),
  why: z.string().describe("What is ambiguous or missing."),
  child: z.string().nullable(),
  link: z
    .string()
    .nullable()
    .optional()
    .describe("A web address from the message that the parent needs to act on this, copied exactly. null if none."),
  source: SourceRef,
  quote: z.string(),
});

export const Extraction = z.object({
  today: z.array(TodayItem).describe("What happened or was announced in today's messages."),
  prep: z.array(PrepItem).describe("Every action a parent or child must take, with the date it is needed."),
  calendar: z.array(CalendarProposal).describe("Dated events and deadlines worth a calendar entry."),
  needs_confirmation: z.array(NeedsConfirmation).describe("Anything that needs action but cannot be dated without guessing."),
  ignored_sources: z
    .array(SourceRef)
    .describe("Ids of input messages with nothing actionable or noteworthy (newsletters with no dates, likes, read receipts)."),
});

export type Extraction = z.infer<typeof Extraction>;
export type PrepItem = z.infer<typeof PrepItem>;
export type CalendarProposal = z.infer<typeof CalendarProposal>;
export type NeedsConfirmation = z.infer<typeof NeedsConfirmation>;
export type TodayItem = z.infer<typeof TodayItem>;
