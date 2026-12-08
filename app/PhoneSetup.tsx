"use client";

// One card to set up a phone: put LFPH Digest on the home screen, then turn on
// reminders. Once both are done it shrinks to a single line.

import { useEffect, useState } from "react";
import { adoptSession, pushPublicKey, subscribePush, testPush, unsubscribePush } from "./actions.ts";
import { words, type Lang } from "./i18n.ts";

type Phone = "ios-safari" | "ios-chrome" | "ios-other" | "android" | "desktop";
type Push = "loading" | "unsupported" | "blocked" | "off" | "on";

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function PhoneSetup({ lang, homeKey, adopt, welcome }: { lang: Lang; homeKey: string; adopt: boolean; welcome: boolean }) {
  const w = words(lang);
  const [phone, setPhone] = useState<Phone | null>(null);
  const [installed, setInstalled] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [push, setPush] = useState<Push>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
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
    const otherBrowser = /CriOS|EdgiOS|FxiOS/i.test(ua);
    setPhone(ios ? (inApp ? "ios-other" : otherBrowser ? "ios-chrome" : "ios-safari") : /android/i.test(ua) ? "android" : "desktop");
    setHidden(!welcome && localStorage.getItem("setup-hidden") === "1");
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as { standalone?: boolean }).standalone));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setPush("unsupported");
      const reg = await navigator.serviceWorker.register("/sw.js");
      if (Notification.permission === "denied") return setPush("blocked");
      setPush((await reg.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setPush("unsupported"));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, [adopt, homeKey, welcome]);

  async function turnOn() {
    setBusy(true);
    setMessage(null);
    try {
      if ((await Notification.requestPermission()) !== "granted") return setPush("blocked");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(await pushPublicKey()) });
      if (!(await subscribePush(JSON.parse(JSON.stringify(sub))))) throw new Error("not saved");
      setPush("on");
      setMessage((await testPush()) ? w.remindersTestSent : w.remindersTestFailed);
    } catch {
      setMessage(w.remindersError);
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await unsubscribePush(sub.endpoint);
      await sub.unsubscribe();
    }
    setPush("off");
    setMessage(null);
    setBusy(false);
  }

  if (!phone || push === "loading" || hidden) return null;

  const ios = phone.startsWith("ios");
  // On iPhone, reminders only work from the home-screen app.
  const homeScreenDone = installed || phone === "desktop";
  const pushPossible = push !== "unsupported" && !(ios && !installed);

  // All set: one quiet line.
  if (homeScreenDone && push === "on") {
    return (
      <section className="card setup done">
        <div className="row">
          <p className="ok">🔔 {w.remindersOn}</p>
          <button className="link" onClick={turnOff} disabled={busy}>
            {w.remindersOff}
          </button>
        </div>
        {message && <p className="meta">{message}</p>}
      </section>
    );
  }

  const steps =
    phone === "ios-safari"
      ? w.stepsIosSafari
      : phone === "ios-chrome"
        ? w.stepsIosChrome
        : phone === "ios-other"
          ? w.stepsIosOther
          : w.stepsAndroid;

  return (
    <section className={`card setup${welcome ? " guide" : ""}`}>
      <h2>📱 {w.setupTitle}</h2>
      <ol className="setup-steps">
        {phone !== "desktop" && (
          <li className={installed ? "done" : undefined}>
            <strong>{w.setupHomeScreen}</strong>
            {installed ? (
              <span className="meta"> ✓</span>
            ) : prompt ? (
              <div>
                <button onClick={() => prompt.prompt().then(() => setPrompt(null))}>{w.installButton}</button>
              </div>
            ) : (
              <ul className="how">
                {steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
                {ios && <li>{w.setupOpenFromHome}</li>}
              </ul>
            )}
          </li>
        )}
        <li className={push === "on" ? "done" : undefined}>
          <strong>{w.remindersTurnOn}</strong>
          {push === "on" ? (
            <span className="meta"> ✓</span>
          ) : !pushPossible ? (
            <p className="meta">{ios ? w.setupAfterHomeScreen : w.remindersUnsupported}</p>
          ) : push === "blocked" ? (
            <p className="meta">{w.remindersBlocked}</p>
          ) : (
            <>
              <p className="meta">{w.remindersOffText}</p>
              <button onClick={turnOn} disabled={busy}>
                {busy ? w.remindersTurningOn : w.remindersTurnOn}
              </button>
            </>
          )}
        </li>
      </ol>
      {message && <p className="meta">{message}</p>}
      {!welcome && (
        <button
          className="link"
          onClick={() => {
            localStorage.setItem("setup-hidden", "1");
            setHidden(true);
          }}
        >
          {w.guideHide}
        </button>
      )}
    </section>
  );
}
