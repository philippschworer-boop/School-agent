import { loadConfig } from "../src/config.ts";
import { isIsoDate, localDate, pretty } from "../src/dates.ts";
import { listDigestDates, loadDigest, loadDone } from "../src/store.ts";
import { logout } from "./actions.ts";
import { DigestView } from "./DigestView.tsx";
import { RunForm } from "./RunForm.tsx";
import { requireSession } from "./session.ts";

export const dynamic = "force-dynamic";
// "Run now" reads the mailbox and calls the model inside this route's server action.
export const maxDuration = 300;

export default async function Home({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireSession();
  const cfg = loadConfig();
  const today = localDate(new Date(), cfg.family.timeZone);
  const dates = await listDigestDates();
  const { date: asked } = await searchParams;
  const date = asked && isIsoDate(asked) ? asked : (dates[0] ?? today);
  const [record, done] = await Promise.all([loadDigest(date), loadDone()]);

  return (
    <main>
      <header className="top">
        <h1>School digest</h1>
        <form action={logout}>
          <button className="link">Log out</button>
        </form>
      </header>
      <p className="sub">Runs by itself at 6 PM on weekdays.</p>

      {dates.length > 0 && (
        <nav className="days" aria-label="Past digests">
          {dates.map((d) => (
            <a key={d} href={`/?date=${d}`} aria-current={d === date ? "page" : undefined}>
              {pretty(d)}
            </a>
          ))}
        </nav>
      )}

      {record ? (
        <DigestView record={record} done={new Set(done)} />
      ) : (
        <section className="card">
          <p className="empty">No digest for {pretty(date)} yet. Run it now to read that day's mail.</p>
        </section>
      )}

      <section className="card">
        <h2>Run for a day</h2>
        <RunForm date={date} />
      </section>
    </main>
  );
}
