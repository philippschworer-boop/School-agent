import { loadConfig } from "../src/config.ts";
import { isIsoDate, localDate, pretty } from "../src/dates.ts";
import { listDigestDates, loadDigest, loadDone } from "../src/store.ts";
import { logout } from "./actions.ts";
import { DigestView } from "./DigestView.tsx";
import { PushToggle } from "./PushToggle.tsx";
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
        <div>
          <h1>School</h1>
          <p className="sub">Updated by itself at 6 PM on school days</p>
        </div>
        <form action={logout}>
          <button className="link">Log out</button>
        </form>
      </header>

      {record ? (
        <DigestView record={record} done={new Set(done)} />
      ) : (
        <section className="card">
          <p className="meta">No digest for {pretty(date)} yet. Open "Update now" below to read that day's mail.</p>
        </section>
      )}

      <PushToggle />

      <details className="panel">
        <summary>Update now or see an earlier day</summary>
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
        <div>
          <RunForm date={date} />
        </div>
      </details>
    </main>
  );
}
