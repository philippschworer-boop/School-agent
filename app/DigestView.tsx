import type { PlanStep } from "../src/calendar/plan.ts";
import { addDays, pretty } from "../src/dates.ts";
import type { DigestRecord } from "../src/pipeline.ts";
import type { PrepItem } from "../src/schema.ts";
import { checkId } from "../src/checks.ts";
import { CheckBox } from "./CheckBox.tsx";

const VERB: Record<PrepItem["category"], string> = {
  bring: "Bring",
  wear: "Wear",
  sign: "Sign",
  pay: "Pay",
  do: "Do",
  deadline: "Reply",
  other: "Note",
};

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
  const tomorrowItems = x.prep.filter((p) => p.due_date === record.tomorrow);
  const tomorrowEvents = x.calendar.filter((c) => c.date === record.tomorrow);
  const coming = [
    ...x.prep
      .filter((p) => p.due_date && p.due_date > record.tomorrow && p.due_date <= horizon)
      .map((p) => ({ date: p.due_date!, child: p.child, text: `${VERB[p.category]}: ${p.what}`, link: p.link ?? null })),
    ...x.calendar
      .filter((c) => c.date && c.date > record.tomorrow && c.date <= horizon)
      .map((c) => ({
        date: c.date!,
        child: c.child,
        text: `${c.topic}${c.all_day ? "" : ` · ${c.start_time}${c.end_time ? `–${c.end_time}` : ""}`}`,
        link: c.link ?? null,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  // Every shared doc, sign-up sheet or payment page still relevant, dated or not.
  const links = [
    ...x.prep.filter((p) => p.link).map((p) => ({ link: p.link!, text: p.what, date: p.due_date, child: p.child })),
    ...x.calendar.filter((c) => c.link).map((c) => ({ link: c.link!, text: c.topic, date: c.date, child: c.child })),
    ...x.needs_confirmation.filter((c) => c.link).map((c) => ({ link: c.link!, text: c.question, date: null, child: c.child })),
  ].filter((l, i, all) => all.findIndex((o) => o.link === l.link) === i);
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
                  {c.child ? `${c.child}: ` : ""}
                  {c.topic}
                </strong>
                {c.all_day ? "" : ` · ${c.start_time}${c.end_time ? `–${c.end_time}` : ""}`}
                {c.location ? ` · ${c.location}` : ""}
                {c.notes ? <div className="quote">{c.notes}</div> : null}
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
            <h3 className="child">{child}</h3>
            <ul className="plain">
              {items.map((p, i) => (
                <li key={i}>
                  <label className="check">
                    <CheckBox id={checkId(p.due_date, p.child, p.what)} initial={done.has(checkId(p.due_date, p.child, p.what))} />
                    <span>
                      <span className="tag">{VERB[p.category]}</span>
                      {p.what}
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
                {c.child ? <strong>{c.child}: </strong> : null}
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
          <ul className="plain">
            {coming.map((r, i) => (
              <li key={i}>
                <span className="when">{pretty(r.date)}</span>
                {r.child ? <strong>{r.child}: </strong> : null}
                {r.text}
                {r.link ? (
                  <>
                    {" "}
                    <a href={r.link} target="_blank" rel="noopener noreferrer">
                      Open link
                    </a>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      {links.length > 0 && (
        <section className="card">
          <h2>Links to act on</h2>
          <ul className="plain">
            {links.map((l) => {
              const id = checkId(null, null, l.link);
              return (
                <li key={l.link}>
                  <label className="check">
                    <CheckBox id={id} initial={done.has(id)} />
                    <span>
                      {l.date ? <span className="when">{pretty(l.date)}</span> : null}
                      {l.child ? <strong>{l.child}: </strong> : null}
                      <a href={l.link} target="_blank" rel="noopener noreferrer">
                        {l.text}
                      </a>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {x.today.length > 0 && (
        <section className="card">
          <h2>Today · {pretty(record.digestDate)}</h2>
          <ul className="plain">
            {x.today.map((t, i) => (
              <li key={i}>
                {t.child ? <strong>{t.child}: </strong> : null}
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
