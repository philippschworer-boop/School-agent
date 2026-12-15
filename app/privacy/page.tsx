// Plain-language data protection page. Public: parents can read it before joining.

import { headers } from "next/headers";
import { loadConfig } from "../../src/config.ts";
import type { Lang } from "../i18n.ts";
import { privacyText } from "../privacy-text.ts";

export const dynamic = "force-dynamic";

export default async function PrivacyPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const asked = (await searchParams).lang;
  const accept = ((await headers()).get("accept-language") ?? "").toLowerCase();
  const lang: Lang = asked === "fr" || asked === "en" ? asked : accept.startsWith("fr") ? "fr" : "en";
  const t = privacyText(lang, loadConfig().family.children[0]?.name ?? "a parent");
  return (
    <main className="privacy">
      <nav className="lang-switch">
        <a href="?lang=fr" aria-current={lang === "fr" ? "page" : undefined}>
          Français
        </a>
        <a href="?lang=en" aria-current={lang === "en" ? "page" : undefined}>
          English
        </a>
      </nav>
      <p className="eyebrow dark">LFPH Digest</p>
      <h1>{t.title}</h1>
      {t.sections.map((s) => (
        <section key={s.h} className="card">
          <h2>{s.h}</h2>
          {s.p.map((p, i) => (
            <p key={i} className="meta">
              {p}
            </p>
          ))}
        </section>
      ))}
    </main>
  );
}
