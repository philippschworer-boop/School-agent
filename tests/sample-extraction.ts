// A realistic model response for the fixtures in fixtures/emails, with a few
// deliberate mistakes (unknown source, unclear date, a date before the message,
// a duplicate) for the guard to catch.

import type { Extraction } from "../src/schema.ts";
import type { SchoolMessage } from "../src/types.ts";

const idOf = (ms: SchoolMessage[], subject: string) => ms.find((m) => m.subject.includes(subject))!.id;

export function sampleExtraction(ms: SchoolMessage[]): Extraction {
  const trip = idOf(ms, "Science Museum");
  const dojo = idOf(ms, "new Story");
  const acorns = idOf(ms, "Acorns");
  const lib = idOf(ms, "library");
  const news = idOf(ms, "Oakfield News");
  return {
    today: [
      { child: "Mia", summary: "Oak Class did fractions; Mrs Patel praised the work.", source: dojo },
      { child: null, summary: "Made up recap.", source: "m_doesnotexist" },
    ],
    prep: [
      { category: "bring", what: "Pack PE kit", child: "Mia", due_date: "2026-12-08", due_time: null, date_certainty: "resolved_relative", owner: "parent", source: dojo, quote: "tomorrow is PE" },
      { category: "bring", what: "Return library book", child: "Mia", due_date: "2026-12-08", due_time: null, date_certainty: "resolved_relative", owner: "child", source: lib, quote: "bring the book back on Tuesday" },
      { category: "sign", what: "Sign and return trip consent slip", child: "Mia", due_date: "2026-12-09", due_time: null, date_certainty: "explicit", owner: "parent", source: trip, quote: "sign and return the consent slip by Wednesday 9th December" },
      { category: "pay", what: "Pay £8.00 trip contribution on ParentPay", child: "Mia", due_date: "2026-12-09", due_time: null, date_certainty: "explicit", owner: "parent", source: trip, quote: "pay the £8.00 contribution on ParentPay" },
      { category: "bring", what: "Pack PE kit", child: "Mia", due_date: "2026-12-08", due_time: null, date_certainty: "resolved_relative", owner: "parent", source: dojo, quote: "PE kits are in school" },
      { category: "bring", what: "Bring empty cardboard box", child: "Leo", due_date: "2026-12-11", due_time: null, date_certainty: "unclear", owner: "parent", source: acorns, quote: "sometime soon" },
      { category: "wear", what: "Christmas jumper", child: "Leo", due_date: "2026-11-27", due_time: null, date_certainty: "resolved_relative", owner: "child", source: acorns, quote: "Christmas jumper day this Friday" },
    ],
    calendar: [
      { topic: "Year 3 trip to the Science Museum", kind: "trip", child: "Mia", date: "2026-12-10", all_day: false, start_time: "08:45", end_time: "15:15", location: "Science Museum", notes: "Packed lunch in a disposable bag, uniform and warm coat.", date_certainty: "explicit", source: trip, quote: "On Thursday 10th December, Year 3 will visit the Science Museum" },
      { topic: "Christmas jumper day", kind: "dress_up_day", child: "Leo", date: "2026-12-11", all_day: true, start_time: "09:00", end_time: null, location: null, notes: "£1 donation.", date_certainty: "resolved_relative", source: acorns, quote: "Christmas jumper day this Friday" },
      { topic: "Model-making box due", kind: "return_item", child: "Leo", date: "2026-12-14", all_day: true, start_time: null, end_time: null, location: null, notes: "", date_certainty: "unclear", source: acorns, quote: "sometime soon" },
    ],
    needs_confirmation: [],
    ignored_sources: [news, "m_bogus"],
  };
}
