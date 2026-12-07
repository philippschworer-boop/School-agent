import type { PlanStep } from "../src/calendar/plan.ts";
import { addDays, pretty } from "../src/dates.ts";
import type { DigestRecord } from "../src/pipeline.ts";
import type { PrepItem } from "../src/schema.ts";
import { checkId } from "../src/checks.ts";
import { sentence, usefulNotes } from "../src/notes.ts";
import { CheckBox } from "./CheckBox.tsx";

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
  type Line = { child: string | null; text: string; detail: string | null; link: string | null };
  const days = new Map<string, Line[]>();
  const add = (date: string, line: Line) => days.set(date, [...(days.get(date) ?? []), line]);
  for (const c of x.calendar) {
    if (!c.date || c.date <= record.tomorrow || c.date > horizon) continue;
    const time = c.all_day ? "" : ` · ${c.start_time}${c.end_time ? `–${c.end_time}` : ""}`;
    add(c.date, { child: c.child, text: `${c.topic}${time}${c.location ? ` · ${c.location}` : ""}`, detail: usefulNotes(c.topic, c.notes), link: c.link ?? null });
  }
  for (const p of x.prep) {
    if (!p.due_date || p.due_date <= record.tomorrow || p.due_date > horizon) continue;
    add(p.due_date, { child: p.child, text: sentence(p.what), detail: null, link: p.link ?? null });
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

  return (
    <>
      <section className="card tomorrow">
        <h2>Tomorrow · {pretty(record.tomorrow)}</h2>
        {tomorrowEvents.length > 0 && (
          <ul className="plain happening">
            {tomorrowEvents.map((c, i) => (
              <li key={i}>
                <strong>
                  {showChild && c.child ? `${c.child}: ` : ""}
                  {c.topic}
                </strong>
                {c.all_day ? "" : ` · ${c.start_time}${c.end_time ? `–${c.end_time}` : ""}`}
                {c.location ? ` · ${c.location}` : ""}
                {(() => {
                  const n = usefulNotes(c.topic, c.notes);
                  if (!n) return null;
                  return n.length <= 60 ? <span className="aside"> · {n}</span> : <div className="quote">{n}</div>;
                })()}
                {c.link ? (
                  <a href={c.link} target="_blank" rel="noopener noreferrer">
                    Open link
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {tomorrowItems.length === 0 && (
          <p className="empty">{tomorrowEvents.length ? "Nothing extra to bring or do." : "Nothing special planned and nothing extra to prepare."}</p>
        )}
        {groupByChild(tomorrowItems).map(([child, items]) => (
          <div key={child}>
            {showChild ? <h3 className="child">{child}</h3> : null}
            <ul className="plain">
              {items.map((p, i) => (
                <li key={i}>
                  <label className="check">
                    <CheckBox id={checkId(p.due_date, p.child, p.what)} initial={done.has(checkId(p.due_date, p.child, p.what))} />
                    <span>
                      {sentence(p.what)}
                      {p.due_time ? ` by ${p.due_time}` : ""}
                      {p.link ? (
                        <>
                          {" "}
                          <a href={p.link} target="_blank" rel="noopener noreferrer">
                            Open link
                          </a>
                        </>
                      ) : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {x.needs_confirmation.length > 0 && (
        <section className="card ask">
          <h2>Needs your answer · not scheduled</h2>
          <ul className="plain">
            {x.needs_confirmation.map((c, i) => (
              <li key={i}>
                {showChild && c.child ? <strong>{c.child}: </strong> : null}
                {c.question}
                {c.link ? (
                  <>
                    {" "}
                    <a href={c.link} target="_blank" rel="noopener noreferrer">
                      Open link
                    </a>
                  </>
                ) : null}
                <div className="quote">
                  “{c.quote}” · {sourceTitle.get(c.source) ?? "message"}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {coming.length > 0 && (
        <section className="card">
          <h2>Coming up</h2>
          <ul className="plain days">
            {coming.map(([date, lines]) => (
              <li key={date}>
                <div className="day">{pretty(date)}</div>
                <ul>
                  {lines.map((r, i) => (
                    <li key={i}>
                      {showChild && r.child ? <strong>{r.child}: </strong> : null}
                      {r.text}
                      {r.link ? (
                        <>
                          {" "}
                          <a href={r.link} target="_blank" rel="noopener noreferrer">
                            Open link
                          </a>
                        </>
                      ) : null}
                      {r.detail && r.detail.length <= 60 ? <span className="aside"> · {r.detail}</span> : null}
                      {r.detail && r.detail.length > 60 ? <div className="quote">{r.detail}</div> : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      {actions.length > 0 && (
        <section className="card">
          <h2>Things to act on</h2>
          <ul className="plain">
            {actions.map((t) => (
              <li key={t.id}>
                <label className="check">
                  <CheckBox id={t.id} initial={done.has(t.id)} />
                  <span>
                    {t.date ? <span className="when">{pretty(t.date)}</span> : null}
                    {showChild && t.child ? <strong>{t.child}: </strong> : null}
                    {t.text}
                    {t.link ? (
                      <>
                        {" "}
                        <a href={t.link} target="_blank" rel="noopener noreferrer">
                          Open link
                        </a>
                      </>
                    ) : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      {x.today.length > 0 && (
        <section className="card">
          <h2>Today · {pretty(record.digestDate)}</h2>
          <ul className="plain">
            {x.today.map((t, i) => (
              <li key={i}>
                {showChild && t.child ? <strong>{t.child}: </strong> : null}
                {t.summary}
              </li>
            ))}
          </ul>
        </section>
      )}

      {plan.length > 0 && (
        <section className="card">
          <h2>Calendar · dry run, nothing written</h2>
          <ul className="plain">
            {plan.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </section>
      )}

      {record.notes.length > 0 && (
        <section className="card notes">
          <h2>About this run</h2>
          <ul className="plain">
            {record.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </section>
      )}

      <details>
        <summary>
          Read {record.messages.length} new email{record.messages.length === 1 ? "" : "s"} ·{" "}
          {new Date(record.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
        </summary>
        <ul>
          {record.messages.map((m) => (
            <li key={m.id}>
              {m.kind === "classdojo" ? "ClassDojo · " : ""}
              {m.subject || m.from}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
