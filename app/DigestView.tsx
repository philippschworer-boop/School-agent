import type { PlanStep } from "../src/calendar/plan.ts";
import { addDays, pretty } from "../src/dates.ts";
import type { DigestRecord } from "../src/pipeline.ts";
import type { PrepItem } from "../src/schema.ts";
import { checkId } from "../src/checks.ts";
import { sentence, usefulNotes } from "../src/notes.ts";
import { CheckBox } from "./CheckBox.tsx";

type Kind = "trip" | "dress_up_day" | "return_item" | "form_deadline" | "payment_deadline" | "event" | "closure" | "other";

/** A small picture for each kind of day, so a busy week can be scanned at a glance. */
function iconFor(kind: Kind | "todo", topic: string): string {
  const t = topic.toLowerCase();
  if (/birthday|anniversaire/.test(t)) return "🎂";
  if (/library|bcd|book|livre/.test(t)) return "📚";
  if (/park|parc|forest|forêt/.test(t)) return "🌳";
  if (/christmas|noël|noel/.test(t)) return "🎄";
  if (/swim|piscine/.test(t)) return "🏊";
  return { trip: "🚌", dress_up_day: "👕", return_item: "🎒", form_deadline: "✍️", payment_deadline: "💶", event: "🎈", closure: "🏠", other: "📌", todo: "✅" }[kind];
}

function weekdayShort(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
}
function dayNum(iso: string) {
  return new Date(`${iso}T12:00:00Z`).getUTCDate();
}
function longDate(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

function OpenLink({ href }: { href: string | null | undefined }) {
  if (!href) return null;
  return (
    <a className="open" href={href} target="_blank" rel="noopener noreferrer">
      Open ↗
    </a>
  );
}

function groupByChild<T extends { child: string | null }>(items: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const i of items) groups.set(i.child ?? "Everyone", [...(groups.get(i.child ?? "Everyone") ?? []), i]);
  return [...groups].sort(([a], [b]) => (a === "Everyone" ? 1 : b === "Everyone" ? -1 : a.localeCompare(b)));
}

function planLabel(s: PlanStep): string | null {
  const who = s.proposal.child ? `${s.proposal.child}: ` : "";
  const what = `${s.proposal.date ? pretty(s.proposal.date) : "?"} · ${who}${s.proposal.topic}`;
  if (s.action === "create") return `Would add ${what}`;
  if (s.action === "update") return `Would update ${what} (${s.changed.join(", ")})`;
  if (s.action === "skip") return `Left alone ${what}: ${s.reason}`;
  return null;
}

export function DigestView({ record, done }: { record: DigestRecord; done: Set<string> }) {
  const x = record.extraction;
  const horizon = addDays(record.digestDate, 21);
  const sourceTitle = new Map([
    ...Object.entries(record.sources ?? {}),
    ...record.messages.map((m): [string, string] => [m.id, m.subject || m.from]),
  ]);
  // With one child, "Theo:" on every line is noise.
  const showChild =
    new Set([...x.prep, ...x.calendar, ...x.needs_confirmation, ...x.today].map((i) => i.child).filter(Boolean)).size > 1;
  const tomorrowItems = x.prep.filter((p) => p.due_date === record.tomorrow);
  const tomorrowEvents = x.calendar.filter((c) => c.date === record.tomorrow);
  // One entry per day: what happens that day first, then what to bring or do for it.
  type Line = { child: string | null; text: string; detail: string | null; link: string | null; icon: string; todo: boolean };
  const days = new Map<string, Line[]>();
  const add = (date: string, line: Line) => days.set(date, [...(days.get(date) ?? []), line]);
  for (const c of x.calendar) {
    if (!c.date || c.date <= record.tomorrow || c.date > horizon) continue;
    const time = c.all_day ? "" : ` · ${c.start_time}${c.end_time ? `–${c.end_time}` : ""}`;
    add(c.date, {
      child: c.child,
      text: `${c.topic}${time}${c.location ? ` · ${c.location}` : ""}`,
      detail: usefulNotes(c.topic, c.notes, c.location),
      link: c.link ?? null,
      icon: iconFor(c.kind, c.topic),
      todo: false,
    });
  }
  for (const p of x.prep) {
    if (!p.due_date || p.due_date <= record.tomorrow || p.due_date > horizon) continue;
    add(p.due_date, { child: p.child, text: sentence(p.what), detail: null, link: p.link ?? null, icon: "•", todo: true });
  }
  const coming = [...days].sort(([a], [b]) => a.localeCompare(b));
  // Everything a parent has to do (sign, pay, fill in, reply), plus any shared doc or sign-up page.
  // Tomorrow's to-dos are left out: they already have their own checklist above.
  const ACTIONS: PrepItem["category"][] = ["sign", "pay", "do", "deadline"];
  const prepActions = x.prep
    // Undated to-dos (bring back a library book) have no day to sit under, so they always go here.
    .filter((p) => p.due_date !== record.tomorrow && (!p.due_date || p.link || ACTIONS.includes(p.category)))
    .map((p) => ({
      id: checkId(p.due_date, p.child, p.what),
      text: sentence(p.what),
      link: p.link ?? null,
      date: p.due_date,
      child: p.child,
    }));
  const seen = new Set(prepActions.flatMap((a) => (a.link ? [a.link] : [])));
  const linkOnly = [
    ...x.calendar.filter((c) => c.link).map((c) => ({ link: c.link!, text: c.topic, date: c.date, child: c.child })),
    ...x.needs_confirmation.filter((c) => c.link).map((c) => ({ link: c.link!, text: c.question, date: null, child: c.child })),
  ]
    .filter((l) => !seen.has(l.link) && seen.add(l.link))
    .map((l) => ({ ...l, id: checkId(null, null, l.link) }));
  const actions = [...prepActions, ...linkOnly].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  const plan = record.calendarPlan.map(planLabel).filter((l): l is string => l !== null);

  const openCount = actions.filter((a) => !done.has(a.id)).length;
  const who = (child: string | null) => (showChild && child ? <span className="who">{child}</span> : null);

  return (
    <>
      <section className="hero">
        <p className="eyebrow">Tomorrow</p>
        <h2 className="hero-date">{longDate(record.tomorrow)}</h2>

        {tomorrowEvents.length === 0 && tomorrowItems.length === 0 && <p className="calm">A normal school day. Nothing special planned.</p>}

        {tomorrowEvents.length > 0 && (
          <ul className="events">
            {tomorrowEvents.map((c, i) => {
              const n = usefulNotes(c.topic, c.notes, c.location);
              const meta = [c.all_day ? null : `${c.start_time}${c.end_time ? `–${c.end_time}` : ""}`, c.location, n].filter(Boolean);
              return (
                <li key={i}>
                  <span className="icon" aria-hidden>
                    {iconFor(c.kind, c.topic)}
                  </span>
                  <div>
                    <div className="event-title">
                      {who(c.child)}
                      {c.topic}
                    </div>
                    {meta.length > 0 && <div className="meta">{meta.join(" · ")}</div>}
                    <OpenLink href={c.link} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {tomorrowItems.length > 0 && (
          <>
            <p className="list-label">Pack and prepare</p>
            {groupByChild(tomorrowItems).map(([child, items]) => (
              <div key={child}>
                {showChild ? <h3 className="child">{child}</h3> : null}
                <ul className="checklist">
                  {items.map((p, i) => {
                    const id = checkId(p.due_date, p.child, p.what);
                    return (
                      <li key={i}>
                        <label className="check">
                          <CheckBox id={id} initial={done.has(id)} />
                          <span>
                            {sentence(p.what)}
                            {p.due_time ? <span className="meta"> by {p.due_time}</span> : null}
                          </span>
                        </label>
                        <OpenLink href={p.link} />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </>
        )}
      </section>

      {x.needs_confirmation.length > 0 && (
        <section className="card ask">
          <h2>Needs your answer</h2>
          <ul className="rows">
            {x.needs_confirmation.map((c, i) => (
              <li key={i}>
                <div>
                  {who(c.child)}
                  {c.question} <OpenLink href={c.link} />
                </div>
                <div className="quote">
                  “{c.quote}” · {sourceTitle.get(c.source) ?? "message"}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {actions.length > 0 && (
        <section className="card">
          <h2>
            Things to act on {openCount > 0 ? <span className="count">{openCount}</span> : <span className="count done">all done</span>}
          </h2>
          <ul className="checklist">
            {actions.map((t) => (
              <li key={t.id}>
                <label className="check">
                  <CheckBox id={t.id} initial={done.has(t.id)} />
                  <span>
                    {who(t.child)}
                    {t.text}
                    {t.date ? <span className="due">{pretty(t.date)}</span> : null}
                  </span>
                </label>
                <OpenLink href={t.link} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {coming.length > 0 && (
        <section className="card">
          <h2>Coming up</h2>
          <ol className="timeline">
            {coming.map(([date, lines]) => (
              <li key={date}>
                <div className="datebox" aria-label={pretty(date)}>
                  <span className="dow">{weekdayShort(date)}</span>
                  <span className="dnum">{dayNum(date)}</span>
                </div>
                <ul>
                  {lines.map((r, i) => (
                    <li key={i} className={r.todo ? "todo" : undefined}>
                      {!r.todo && (
                        <span className="icon sm" aria-hidden>
                          {r.icon}
                        </span>
                      )}
                      <span>
                        {who(r.child)}
                        {r.todo ? <span className="bring">To do: </span> : null}
                        {r.text}
                        {r.detail ? <span className="meta"> · {r.detail}</span> : null} <OpenLink href={r.link} />
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
      )}

      {x.today.length > 0 && (
        <section className="card quiet">
          <h2>News from school today</h2>
          <ul className="rows">
            {x.today.map((t, i) => (
              <li key={i}>
                {who(t.child)}
                {t.summary}
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="fineprint">
        <summary>
          Read {record.messages.length} new email{record.messages.length === 1 ? "" : "s"} on{" "}
          {new Date(record.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Copenhagen" })}
        </summary>
        <ul>
          {record.messages.map((m) => (
            <li key={m.id}>
              {m.kind === "classdojo" ? "ClassDojo · " : ""}
              {m.subject || m.from}
            </li>
          ))}
          {record.notes.map((n, i) => (
            <li key={`n${i}`}>{n}</li>
          ))}
          {plan.map((l, i) => (
            <li key={`p${i}`}>{l}</li>
          ))}
        </ul>
      </details>
    </>
  );
}
