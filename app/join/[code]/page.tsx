import { classTitle } from "../../../src/classname.ts";
import { headers } from "next/headers";
import { words, type Lang } from "../../i18n.ts";
import { JoinForm } from "./JoinForm.tsx";

export const dynamic = "force-dynamic";

export default async function JoinPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ lang?: string }> }) {
  const { code } = await params;
  const asked = (await searchParams).lang;
  // French when asked for, or when the phone prefers French over English.
  const accept = ((await headers()).get("accept-language") ?? "").toLowerCase();
  const lang: Lang = asked === "fr" || asked === "en" ? asked : accept.startsWith("fr") ? "fr" : "en";
  const w = words(lang);
  return (
    <div className="login">
      <nav className="lang-switch">
        <a href="?lang=fr" aria-current={lang === "fr" ? "page" : undefined}>
          Français
        </a>
        <a href="?lang=en" aria-current={lang === "en" ? "page" : undefined}>
          English
        </a>
      </nav>
      <p className="eyebrow dark">LFPH Digest · {classTitle()}</p>
      <h1>{w.joinTitle}</h1>
      <p className="meta">{w.joinText}</p>
      <JoinForm code={code} lang={lang} />
    </div>
  );
}
