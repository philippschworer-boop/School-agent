import { headers } from "next/headers";
import { loadConfig } from "../src/config.ts";
import { isIsoDate, localDate, pretty } from "../src/dates.ts";
import { forFamily, getClass, OWNER } from "../src/families.ts";
import { listDigestDates, loadDigest, loadTicks } from "../src/store.ts";
import { logout, newInviteAction, removeFamilyAction } from "./actions.ts";
import { CopyLink } from "./CopyLink.tsx";
import { DigestView } from "./DigestView.tsx";
import { PushToggle } from "./PushToggle.tsx";
import { RunForm } from "./RunForm.tsx";
import { ownerChild, requireSession } from "./session.ts";

export const dynamic = "force-dynamic";
// "Update now" reads the mailbox and calls the model inside this route's server action.
export const maxDuration = 300;

export default async function Home({ searchParams }: { searchParams: Promise<{ date?: string; welcome?: string }> }) {
  const { family, admin } = await requireSession();
  const cfg = loadConfig();
  const today = localDate(new Date(), cfg.family.timeZone);
  const dates = await listDigestDates();
  const { date: asked, welcome } = await searchParams;
  const date = asked && isIsoDate(asked) ? asked : (dates[0] ?? today);
  const [record, ticks] = await Promise.all([loadDigest(date), loadTicks(family.id)]);
  const cls = admin ? await getClass(ownerChild()) : null;
  const host = (await headers()).get("host") ?? "schoolagentphlf.vercel.app";
  const invite = cls ? `https://${host}/join/${cls.inviteCode}` : null;

  return (
    <main>
      <header className="top">
        <div>
          <h1>{family.child}'s school</h1>
          <p className="sub">Updated by itself at 6 PM on school days</p>
        </div>
        <form action={logout}>
          <button className="link">Log out</button>
        </form>
      </header>

      {welcome && (
        <section className="card welcome">
          <h2>Welcome 👋</h2>
          <p className="meta">
            This page shows what's happening at school tomorrow and what to pack, read from the class emails. Add it to your home screen and turn on
            reminders below to get it on your phone.
          </p>
        </section>
      )}

      {record ? (
        <DigestView record={forFamily(record, family.child)} done={new Set(ticks)} />
      ) : (
        <section className="card">
          <p className="meta">Nothing here yet. The first update comes in this evening at 6 PM.</p>
        </section>
      )}

      <PushToggle />

      {cls && invite && (
        <section className="card" id="families">
          <h2>Invite the class</h2>
          <p className="meta">Share this link in the class parents' group. Parents type their child's first name and they're in. Two parents typing the same name share one family.</p>
          <CopyLink url={invite} />
          <p className="list-label dark">{cls.families.length} families</p>
          <ul className="rows">
            {cls.families.map((f) => (
              <li key={f.id} className="family">
                <span>
                  {f.child}
                  {f.id === OWNER ? <span className="meta"> · you</span> : null}
                </span>
                {f.id !== OWNER && (
                  <form action={removeFamilyAction}>
                    <input type="hidden" name="id" value={f.id} />
                    <button className="link">Remove</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          <form action={newInviteAction}>
            <button className="secondary">Make a new link (the old one stops working)</button>
          </form>
        </section>
      )}

      <details className="panel">
        <summary>{admin ? "Update now or see an earlier day" : "See an earlier day"}</summary>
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
      </details>
    </main>
  );
}
