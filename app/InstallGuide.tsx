"use client";

// Step-by-step help to put the page on the home screen and turn on reminders,
// for the phone the parent is actually holding.

import { useEffect, useState } from "react";
import { adoptSession } from "./actions.ts";
import { words, type Lang } from "./i18n.ts";

type Phone = "ios-safari" | "ios-chrome" | "ios-other" | "android" | "desktop";

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

export function InstallGuide({ lang, homeKey, adopt, welcome }: { lang: Lang; homeKey: string; adopt: boolean; welcome: boolean }) {
  const w = words(lang);
  const [phone, setPhone] = useState<Phone | null>(null);
  const [installed, setInstalled] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    // Signed in by the link: keep it, and keep the key in the address so the
    // home-screen app (which starts from this address on iPhone) is signed in too.
    if (adopt) adoptSession(homeKey).catch(() => {});
    const url = new URL(window.location.href);
    if (url.searchParams.get("k") !== homeKey) {
      url.searchParams.set("k", homeKey);
      window.history.replaceState(null, "", url);
    }
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const inApp = /FBAN|FBAV|Instagram|WhatsApp|Line\/|Messenger|GSA\//i.test(ua);
    // Chrome, Edge and Firefox on iPhone can add to the home screen from their Share button.
    const otherBrowser = /CriOS|EdgiOS|FxiOS/i.test(ua);
    setPhone(ios ? (inApp ? "ios-other" : otherBrowser ? "ios-chrome" : "ios-safari") : /android/i.test(ua) ? "android" : "desktop");
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as { standalone?: boolean }).standalone));
    setHidden(!welcome && localStorage.getItem("install-guide-hidden") === "1");
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, [adopt, homeKey, welcome]);

  if (!phone || installed || hidden) return null;
  if (phone === "desktop" && !welcome) return null;

  const steps =
    phone === "ios-safari"
      ? w.stepsIosSafari
      : phone === "ios-chrome"
        ? w.stepsIosChrome
        : phone === "ios-other"
        ? w.stepsIosOther
        : phone === "android"
          ? w.stepsAndroid
          : w.stepsDesktop;

  return (
    <section className="card guide">
      <h2>{w.guideTitle}</h2>
      <p className="meta">{w.guideWhy}</p>
      {prompt ? (
        <button onClick={() => prompt.prompt().then(() => setPrompt(null))}>
          {w.installButton}
        </button>
      ) : (
        <ol className="steps">
          {steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
      <p className="meta">{w.guideThen}</p>
      {!welcome && (
        <button
          className="link"
          onClick={() => {
            localStorage.setItem("install-guide-hidden", "1");
            setHidden(true);
          }}
        >
          {w.guideHide}
        </button>
      )}
    </section>
  );
}
