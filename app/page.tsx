import type { Metadata } from "next";
import { headers } from "next/headers";
import { loadConfig } from "../src/config.ts";
import { addDays, isIsoDate, localDate, pretty } from "../src/dates.ts";
import { forFamily, getClass, OWNER } from "../src/families.ts";
import { localize } from "../src/translate.ts";
import { classTitle } from "../src/classname.ts";
import { lastSeen, listDigestDates, loadEvening, loadDigest, loadPush, loadSchoolInfo, loadTicks, markSeen, type SchoolInfo } from "../src/store.ts";
import { familyOf } from "../src/push.ts";
import { breakOn } from "../src/schoolsite.ts";
import { keepNewestPhoneAction, logout, newInviteAction, removeFamilyAction, switchLanguage } from "./actions.ts";
import { words } from "./i18n.ts";
import { CopyLink } from "./CopyLink.tsx";
import { DigestView, Fineprint } from "./DigestView.tsx";
import { ResendForm, RunForm } from "./RunForm.tsx";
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
  const evening = admin ? await loadEvening().catch(() => null) : null;
  const phones = new Map<string, number>();
  for (const sub of push?.subscriptions ?? []) phones.set(familyOf(sub), (phones.get(familyOf(sub)) ?? 0) + 1);
  const remindersOn = new Set(phones.keys());
  const usage = (id: string, joinedAt: string) =>
    [w.joined(pretty(joinedAt.slice(0, 10))), seen[id] ? w.lastOpened(seen[id] === today ? w.today : pretty(seen[id])) : w.notOpened, remindersOn.has(id) ? `${w.remindersOnShort}${(phones.get(id) ?? 0) > 1 ? ` (${phones.get(id)})` : ""}` : null]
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
                {(phones.get(f.id) ?? 0) > 1 && (
                  <form action={keepNewestPhoneAction}>
                    <input type="hidden" name="id" value={f.id} />
                    <button className="link">{lang === "fr" ? "Garder le dernier téléphone" : "Keep newest phone only"}</button>
                  </form>
                )}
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
        {evening ? (
          <p className="meta">
            {lang === "fr" ? "Dernière mise à jour du soir" : "Last evening update"}:{" "}
            {new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", {
              timeZone: cfg.family.timeZone,
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(evening.at))}
            {" · "}
            {evening.done === false
              ? `${lang === "fr" ? "échec" : "failed"}: ${evening.error ?? ""}`
              : evening.pushed === undefined
                ? "ok"
                : evening.kind
                  ? `${evening.pushed} ${lang === "fr" ? "téléphone(s) prévenu(s)" : evening.pushed === 1 ? "phone notified" : "phones notified"}`
                  : lang === "fr"
                    ? "pas de rappel ce soir"
                    : "no reminder tonight"}
            {evening.done !== false && evening.error ? ` · push: ${evening.error}` : ""}
          </p>
        ) : null}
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
            <ResendForm />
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
