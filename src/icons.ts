// A small picture for each kind of day, so a busy week can be scanned at a glance.

type Kind = "trip" | "dress_up_day" | "return_item" | "form_deadline" | "payment_deadline" | "event" | "closure" | "other";

export function iconFor(kind: Kind | "todo", topic: string): string {
  const t = topic.toLowerCase();
  if (/birthday|anniversaire/.test(t)) return "🎂";
  if (/library|bcd|book|livre/.test(t)) return "📚";
  if (/park|parc|forest|forêt/.test(t)) return "🌳";
  if (/christmas|noël|noel/.test(t)) return "🎄";
  if (/swim|piscine/.test(t)) return "🏊";
  if (/bak|cook|cuisin|pâtiss|gâteau|cake|biscuit|cookie|nødder|nodder/.test(t)) return "🍪";
  if (/show|spectacle|concert|chorale|choir|theat/.test(t)) return "🎭";
  return { trip: "🚌", dress_up_day: "👕", return_item: "🎒", form_deadline: "✍️", payment_deadline: "💶", event: "🎈", closure: "🏠", other: "📌", todo: "✅" }[kind];
}

