import type { Metadata } from "next";
import { headers } from "next/headers";
import { loadConfig } from "../src/config.ts";
import { addDays, isIsoDate, localDate, pretty } from "../src/dates.ts";
import { forFamily, getClass, OWNER } from "../src/families.ts";
import { localize } from "../src/translate.ts";
import { classTitle } from "../src/classname.ts";
import { lastSeen, listDigestDates, loadDigest, loadPush, loadSchoolInfo, loadTicks, markSeen, type SchoolInfo } from "../src/store.ts";
import { familyOf } from "../src/push.ts";
import { breakOn } from "../src/schoolsite.ts";
import { logout, newInviteAction, removeFamilyAction, switchLanguage } from "./actions.ts";
import { words } from "./i18n.ts";
import { CopyLink } from "./CopyLink.tsx";
import { DigestView, Fineprint } from "./DigestView.tsx";
import { RunForm } from "./RunForm.tsx";
import { PhoneSetup } from "./PhoneSetup.tsx";
import { hasSessionCookie, homeKey, ownerChild, requireSession } from "./session.ts";

export const dynamic = "force-dynamic";
// "Update now" reads the mailbox and calls the model inside this route's server action.
export const maxDuration = 300;

type Params = { date?: string; welcome?: string; k?: string };

/** Each family's home-screen app starts from its own link (see /api/manifest). */
export async function generateMetadata({ searchParams }: { searchParams: Promise<Params> }): Promise<Metadata> {
  const { k } = await searchParams;
  const viewer = await requireSession(k).catch(() => null);
  return viewer ? { manifest: `/api/manifest?k=${encodeURIComponent(homeKey(viewer.family.id))}` } : {};
}

/** A ticked "Things to act on" item stays visible (struck through) this long, then goes away. */
const TICKED_SHOWN_MS = 24 * 60 * 60 * 1000;

export default async function Home({ searchParams }: { searchParams: Promise<Params> }) {
  const { k } = await searchParams;
  const { family, admin } = await requireSession(k);
  const adopt = !(await hasSessionCookie());
  const lang = family.lang ?? "en";
  const w = words(lang);
  const cfg = loadConfig();
  const today = localDate(new Date(), cfg.family.timeZone);
  const dates = await listDigestDates();
  const { date: asked, welcome } = await searchParams;
  const date = asked && isIsoDate(asked) ? asked : (dates[0] ?? today);
  const [record, ticks, school] = await Promise.all([loadDigest(date), loadTicks(family.id), loadSchoolInfo().catch(() => ({}) as SchoolInfo)]);
  const cls = admin ? await getClass(ownerChild()) : null;
  await markSeen(family.id, today).catch(() => undefined);
  const [seen, push]: [Record<string, string>, Awaited<ReturnType<typeof loadPush>> | null] = admin
    ? await Promise.all([lastSeen().catch(() => ({})), loadPush().catch(() => null)])
    : [{}, null];
  const remindersOn = new Set((push?.subscriptions ?? []).map(familyOf));
  const usage = (id: string, joinedAt: string) =>
    [w.joined(pretty(joinedAt.slice(0, 10))), seen[id] ? w.lastOpened(seen[id] === today ? w.today : pretty(seen[id])) : w.notOpened, remindersOn.has(id) ? w.remindersOnShort : null]
      .filter(Boolean)
      .join(" · ");
  const host = (await headers()).get("host") ?? "schoolagentphlf.vercel.app";
  const invite = cls ? `https://${host}/join/${cls.inviteCode}` : null;

  return (
    <main>
      <header className="top">
        <div>
          <h1>{classTitle()}</h1>
          <p className="sub">{w.calendarOf(family.child)}</p>
        </div>
        <div className="top-actions">
          <form action={switchLanguage}>
            <button className="pill">{w.language}</button>
          </form>
        </div>
      </header>

      {welcome && (
        <section className="card welcome">
          <h2>{w.welcomeTitle}</h2>
          <p className="meta">{w.welcomeText}</p>
        </section>
      )}

      {welcome ? <PhoneSetup lang={lang} homeKey={homeKey(family.id)} adopt={adopt} welcome /> : null}

      {record ? (
        <DigestView
          record={localize(forFamily(record, family.child), lang)}
          done={new Set(Object.keys(ticks))}
          hidden={new Set(Object.entries(ticks).filter(([, at]) => !at || Date.now() - Date.parse(at) > TICKED_SHOWN_MS).map(([id]) => id))}
          lang={lang}
          feed={`${host}/api/calendar/${homeKey(family.id)}.ics`}
          today={today}
          school={{
            lunch: Object.fromEntries((school.menu?.days ?? []).map((d) => [d.date, d.dishes])),
            holiday: breakOn(school, addDays(record.digestDate, 1))?.label ?? null,
          }}
        />
      ) : (
        <section className="card">
          <p className="meta">{w.nothingYet}</p>
        </section>
      )}

      {!welcome ? <PhoneSetup lang={lang} homeKey={homeKey(family.id)} adopt={adopt} welcome={false} /> : null}

      {cls && invite && (
        <section className="card" id="families">
          <h2>{w.inviteTitle}</h2>
          <p className="meta">{w.inviteText}</p>
          <CopyLink url={invite} lang={lang} />
          <p className="list-label dark">
            {w.families(cls.families.length)} · {w.openedThisWeek(cls.families.filter((f) => seen[f.id] && seen[f.id] >= addDays(today, -6)).length)} ·{" "}
            {w.withReminders(cls.families.filter((f) => remindersOn.has(f.id)).length)}
          </p>
          <ul className="rows">
            {cls.families.map((f) => (
              <li key={f.id} className="family">
                <span>
                  {f.child}
                  {f.id === OWNER ? <span className="meta"> · {w.you}</span> : null}
                  <span className="meta usage">{usage(f.id, f.joinedAt)}</span>
                </span>
                {f.id !== OWNER && (
                  <form action={removeFamilyAction}>
                    <input type="hidden" name="id" value={f.id} />
                    <button className="link">{w.remove}</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          <form action={newInviteAction}>
            <button className="link">{w.newLink}</button>
          </form>
        </section>
      )}

      <details className="panel">
        <summary>{admin ? w.updateOrEarlier : w.earlierDay}</summary>
        {record ? <Fineprint record={record} lang={lang} /> : null}
        <p className="meta">{w.updatedDaily}</p>
        <div>
          {dates.length > 0 && (
            <nav className="days" aria-label="Earlier digests">
              {dates.map((d) => (
                <a key={d} href={`/?date=${d}`} aria-current={d === date ? "page" : undefined}>
                  {pretty(d)}
                </a>
              ))}
            </nav>
          )}
        </div>
        {admin && (
          <div>
            <RunForm date={date} />
          </div>
        )}
        <p className="meta">
          <a href={`/privacy?lang=${lang}`}>{lang === "fr" ? "Protection des données" : "Data protection"}</a>
        </p>
        <div>
          <form action={logout}>
            <button className="link">{w.logout}</button>
          </form>
        </div>
      </details>
    </main>
  );
}
