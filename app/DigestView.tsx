import type { PlanStep } from "../src/calendar/plan.ts";
import { addDays, pretty } from "../src/dates.ts";
import type { DigestRecord } from "../src/pipeline.ts";
import type { PrepItem } from "../src/schema.ts";
import { checkId } from "../src/checks.ts";
import { CalendarButton } from "./CalendarButton.tsx";
import { Hint } from "./Hint.tsx";
import { englishOf } from "../src/translate.ts";
import { iconFor } from "../src/icons.ts";
import { isStaffNote, sentence, usefulNotes, withoutRepeats } from "../src/notes.ts";
import { CheckBox } from "./CheckBox.tsx";
import { locale, words, type Lang } from "./i18n.ts";

function weekdayShort(iso: string, loc: string) {
  return new Date(`${iso}T12:00:00Z`)
    .toLocaleDateString(loc, { weekday: "short", timeZone: "UTC" })
    .replace(".", "");
}
function shortDate(iso: string, loc: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(loc, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
function dayNum(iso: string) {
  return new Date(`${iso}T12:00:00Z`).getUTCDate();
}
function longDate(iso: string, loc: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(loc, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

function OpenLink({
  href,
  label,
}: {
  href: string | null | undefined;
  label: string;
}) {
  if (!href) return null;
  return (
    <a className="open" href={href} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
}

/** Tap to see the teacher's own words and which email they came from. */
function Source({
  quote,
  title,
  label,
}: {
  quote: string | undefined;
  title: string | undefined;
  label: string;
}) {
  if (!quote) return null;
  return (
    <details className="src">
      <summary aria-label={label}>ⓘ</summary>
      <blockquote>“{quote}”</blockquote>
      {title ? <div className="src-title">{title}</div> : null}
    </details>
  );
}

function groupByChild<T extends { child: string | null }>(
  items: T[],
): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const i of items)
    groups.set(i.child ?? "Everyone", [
      ...(groups.get(i.child ?? "Everyone") ?? []),
      i,
    ]);
  return [...groups].sort(([a], [b]) =>
    a === "Everyone" ? 1 : b === "Everyone" ? -1 : a.localeCompare(b),
  );
}

function planLabel(s: PlanStep): string | null {
  const who = s.proposal.child ? `${s.proposal.child}: ` : "";
  const what = `${s.proposal.date ? pretty(s.proposal.date) : "?"} · ${who}${s.proposal.topic}`;
  if (s.action === "create") return `Would add ${what}`;
  if (s.action === "update")
    return `Would update ${what} (${s.changed.join(", ")})`;
  if (s.action === "skip") return `Left alone ${what}: ${s.reason}`;
  return null;
}

export interface SchoolDays {
  /** Lunch per date, from the canteen menu. */
  lunch: Record<string, string>;
  /** The holiday between the digest's evening and the next school day, if any. */
  holiday: string | null;
}

export function DigestView({
  record,
  done,
  lang = "en",
  feed,
  school,
  today,
  hidden,
}: {
  record: DigestRecord;
  done: Set<string>;
  lang?: Lang;
  feed?: string;
  school?: SchoolDays;
  /** The family's local date, so a digest read on the day itself says Today. */
  today?: string;
  /** Ticked a while ago: left out of "Things to act on". */
  hidden?: Set<string>;
}) {
  const w = words(lang);
  const loc = locale(lang);
  const x = withoutRepeats(record.extraction);
  const horizon = addDays(record.digestDate, 21);
  const sourceTitle = new Map([
    ...Object.entries(record.sources ?? {}),
    ...record.messages.map((m): [string, string] => [
      m.id,
      m.subject || m.from,
    ]),
  ]);
  // With one child, "Theo:" on every line is noise.
  const showChild =
    new Set(
      [...x.prep, ...x.calendar, ...x.needs_confirmation, ...x.today]
        .map((i) => i.child)
        .filter(Boolean),
    ).size > 1;
  const tomorrowItems = x.prep.filter((p) => p.due_date === record.tomorrow);
  // A teacher away is worth knowing but isn't an event: a quiet line, never a card, never a time.
  const tomorrowAll = x.calendar.filter((c) => c.date === record.tomorrow);
  const tomorrowEvents = tomorrowAll.filter((c) => !isStaffNote(c));
  const tomorrowStaff = tomorrowAll.filter(isStaffNote);
  // One entry per day: what happens that day first, then what to bring or do for it.
  type Line = {
    child: string | null;
    text: string;
    detail: string | null;
    link: string | null;
    icon: string;
    todo: boolean;
    staff?: boolean;
    event?: (typeof x.calendar)[number];
    quote: string;
    source: string;
  };
  const days = new Map<string, Line[]>();
  const add = (date: string, line: Line) =>
    days.set(date, [...(days.get(date) ?? []), line]);
  for (const c of x.calendar) {
    if (!c.date || c.date <= record.tomorrow || c.date > horizon) continue;
    const staff = isStaffNote(c);
    const time = c.all_day || staff
      ? ""
      : ` · ${c.start_time}${c.end_time ? `–${c.end_time}` : ""}`;
    add(c.date, {
      child: c.child,
      text: `${c.topic}${time}${c.location ? ` · ${c.location}` : ""}`,
      detail: usefulNotes(c.topic, c.notes, c.location),
      link: c.link ?? null,
      icon: staff ? "👩‍🏫" : iconFor(c.kind, c.topic),
      todo: false,
      staff,
      event: c,
      quote: c.quote,
      source: c.source,
    });
  }
  // What to bring or wear goes under its day. Tasks (sign, pay, fill in) live in "Things to act on" only.
  const ACTIONS: PrepItem["category"][] = ["sign", "pay", "do", "deadline"];
  const isAction = (p: PrepItem) =>
    !p.due_date || Boolean(p.link) || ACTIONS.includes(p.category);
  for (const p of x.prep) {
    if (
      !p.due_date ||
      p.due_date <= record.tomorrow ||
      p.due_date > horizon ||
      isAction(p)
    )
      continue;
    const icon =
      p.category === "wear" ? "👕" : p.category === "bring" ? "🎒" : "📌";
    add(p.due_date, {
      child: p.child,
      text: sentence(p.what),
      detail: null,
      link: null,
      icon,
      todo: true,
      quote: p.quote,
      source: p.source,
    });
  }
  const coming = [...days].sort(([a], [b]) => a.localeCompare(b));
  // Everything a parent has to do (sign, pay, fill in, reply), plus any shared doc or sign-up page.
  // Tomorrow's to-dos are left out: they already have their own checklist above.
  const prepActions = x.prep
    // Undated to-dos (bring back a library book) have no day to sit under, so they always go here.
    .filter((p) => p.due_date !== record.tomorrow && isAction(p))
    .map((p) => ({
      id: checkId(p.due_date, p.child, englishOf(p)),
      text: sentence(p.what),
      link: p.link ?? null,
      date: p.due_date,
      child: p.child,
      quote: p.quote as string | undefined,
      source: p.source as string | undefined,
    }));
  const seen = new Set(prepActions.flatMap((a) => (a.link ? [a.link] : [])));
  const linkOnly = [
    ...x.calendar
      .filter((c) => c.link)
      .map((c) => ({
        link: c.link!,
        text: c.topic,
        date: c.date,
        child: c.child,
        quote: c.quote,
        source: c.source,
      })),
    ...x.needs_confirmation
      .filter((c) => c.link)
      .map((c) => ({
        link: c.link!,
        text: c.question,
        date: null,
        child: c.child,
        quote: c.quote,
        source: c.source,
      })),
  ]
    .filter((l) => !seen.has(l.link) && seen.add(l.link))
    .map((l) => ({ ...l, id: checkId(null, null, l.link) }));
  const actions = [...prepActions, ...linkOnly].filter((a) => !hidden?.has(a.id)).sort((a, b) =>
    (a.date ?? "9999").localeCompare(b.date ?? "9999"),
  );
  const plan = record.calendarPlan
    .map(planLabel)
    .filter((l): l is string => l !== null);

  const openCount = actions.filter((a) => !done.has(a.id)).length;
  const who = (child: string | null) =>
    showChild && child ? <span className="who">{child}</span> : null;

  const renderDay = ([date, lines]: [string, Line[]]) => (
    <li key={date}>
      <div className="datebox" aria-label={shortDate(date, loc)}>
        <span className="dow">{weekdayShort(date, loc)}</span>
        <span className="dnum">{dayNum(date)}</span>
      </div>
      <ul>
        {lines.map((r, i) => (
          <li key={i} className={r.todo ? "todo" : r.staff ? "staff" : undefined}>
            <span className="icon sm" aria-hidden>
              {r.icon}
            </span>
            <span>
              {who(r.child)}
              {r.text}
              {r.detail ? <span className="meta"> · {r.detail}</span> : null}
              <span className="item-actions">
                <OpenLink href={r.link} label={w.open} />
                <Source
                  quote={r.quote}
                  title={sourceTitle.get(r.source)}
                  label={w.source}
                />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </li>
  );

  return (
    <>
      <section className="hero">
        <p className="eyebrow">
          {today && record.tomorrow === today
            ? w.todayTitle
            : today && record.tomorrow < today
              ? w.pastDay
              : record.tomorrow === addDays(record.digestDate, 1)
                ? w.tomorrow
                : school?.holiday
                  ? w.backToSchool
                  : w.nextSchoolDay}
        </p>
        <h2 className="hero-date">{longDate(record.tomorrow, loc)}</h2>
        {school?.holiday ? (
          <p className="holiday">🎉 {school.holiday}</p>
        ) : null}

        {tomorrowEvents.length === 0 && tomorrowItems.length === 0 && (
          <p className="calm">{w.normalDay}</p>
        )}

        {tomorrowEvents.length > 0 && (
          <ul className="events">
            {tomorrowEvents.map((c, i) => {
              const n = usefulNotes(c.topic, c.notes, c.location);
              const meta = [
                c.all_day
                  ? null
                  : `${c.start_time}${c.end_time ? `–${c.end_time}` : ""}`,
                c.location,
                n,
              ].filter(Boolean);
              return (
                <li key={i}>
                  <span className="icon" aria-hidden>
                    {iconFor(c.kind, c.topic)}
                  </span>
                  <div>
                    <div className="event-title">
                      {who(c.child)}
                      {c.topic}
                      <Source
                        quote={c.quote}
                        title={sourceTitle.get(c.source)}
                        label={w.source}
                      />
                    </div>
                    {meta.length > 0 && (
                      <div className="meta">{meta.join(" · ")}</div>
                    )}
                    {c.link ? (
                      <div className="item-actions">
                        <OpenLink href={c.link} label={w.open} />
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {tomorrowItems.length > 0 && (
          <>
            <p className="list-label">{w.packPrepare}</p>
            {groupByChild(tomorrowItems).map(([child, items]) => (
              <div key={child}>
                {showChild ? <h3 className="child">{child}</h3> : null}
                <ul className="checklist">
                  {items.map((p, i) => {
                    const id = checkId(p.due_date, p.child, englishOf(p));
                    return (
                      <li key={i}>
                        <label className="check">
                          <CheckBox id={id} initial={done.has(id)} />
                          <span>
                            {sentence(p.what)}
                            {p.due_time ? (
                              <span className="meta">
                                {" "}
                                {w.by} {p.due_time}
                              </span>
                            ) : null}
                          </span>
                        </label>
                        <OpenLink href={p.link} label={w.open} />
                        <Source
                          quote={p.quote}
                          title={sourceTitle.get(p.source)}
                          label={w.source}
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </>
        )}

        {tomorrowStaff.length > 0 || school?.lunch[record.tomorrow] ? (
          <div className="hero-foot">
            {tomorrowStaff.map((c, i) => (
              <p key={i} className="staff-note">
                👩‍🏫 <span>{c.topic}</span>
              </p>
            ))}
            {school?.lunch[record.tomorrow] ? (
              <p className="lunch">
                🍽️ {w.lunch}: <span>{school.lunch[record.tomorrow]}</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      {x.needs_confirmation.length > 0 && (
        <section className="card ask">
          <h2>{w.needsAnswer}</h2>
          <ul className="rows">
            {x.needs_confirmation.map((c, i) => (
              <li key={i}>
                <div>
                  {who(c.child)}
                  {c.question} <OpenLink href={c.link} label={w.open} />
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
            {w.actOn}{" "}
            {openCount > 0 ? (
              <span className="count">{openCount}</span>
            ) : (
              <span className="count done">{w.allDone}</span>
            )}
          </h2>
          <Hint id="act-on" text={w.actOnHint} />
          <ul className="checklist">
            {actions.map((t) => (
              <li key={t.id}>
                <label className="check">
                  <CheckBox id={t.id} initial={done.has(t.id)} />
                  <span>
                    {who(t.child)}
                    {t.text}
                    {t.date ? (
                      <span className="due">{shortDate(t.date, loc)}</span>
                    ) : null}
                  </span>
                </label>
                <OpenLink href={t.link} label={w.open} />
                <Source
                  quote={t.quote}
                  title={t.source ? sourceTitle.get(t.source) : undefined}
                  label={w.source}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {coming.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2>{w.comingUp}</h2>
            {feed ? (
              <CalendarButton feed={feed} label={w.addToCalendar} />
            ) : null}
          </div>
          <Hint id="coming-up" text={w.comingUpHint} />
          <ol className="timeline">
            {coming
              .filter(([d]) => d <= addDays(record.tomorrow, 7))
              .map(renderDay)}
          </ol>
          {coming.some(([d]) => d > addDays(record.tomorrow, 7)) && (
            <details className="more">
              <summary>
                {w.later(
                  coming.filter(([d]) => d > addDays(record.tomorrow, 7))
                    .length,
                )}
              </summary>
              <ol className="timeline">
                {coming
                  .filter(([d]) => d > addDays(record.tomorrow, 7))
                  .map(renderDay)}
              </ol>
            </details>
          )}
        </section>
      )}

      {school && Object.keys(school.lunch).some((d) => d > record.tomorrow) && (
        <section className="card menu">
          <details>
            <summary>🍽️ {w.canteenMenu}</summary>
            <ul className="rows">
              {Object.entries(school.lunch)
                .filter(
                  ([d]) =>
                    d > record.tomorrow && d <= addDays(record.tomorrow, 7),
                )
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([d, dishes]) => (
                  <li key={d}>
                    <span className="due">{shortDate(d, loc)}</span> {dishes}
                  </li>
                ))}
            </ul>
          </details>
        </section>
      )}

      {x.today.length > 0 && (
        <section className="card quiet">
          <h2>{w.news}</h2>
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
    </>
  );
}

/** What was read and when: for the panel at the bottom of the page. */
export function Fineprint({
  record,
  lang = "en",
}: {
  record: DigestRecord;
  lang?: Lang;
}) {
  const w = words(lang);
  const loc = locale(lang);
  const plan = record.calendarPlan
    .map(planLabel)
    .filter((l): l is string => l !== null);
  return (
    <details className="fineprint">
      <summary>
        {w.readEmails(
          record.messages.length,
          new Date(record.createdAt).toLocaleString(loc, {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Europe/Copenhagen",
          }),
        )}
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
  );
}
