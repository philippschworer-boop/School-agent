"use client";

import { useEffect, useState } from "react";
import { words, type Lang } from "./i18n.ts";
import { pushPublicKey, subscribePush, testPush, unsubscribePush } from "./actions.ts";

type State = "loading" | "unsupported" | "needs-home-screen" | "blocked" | "off" | "on";

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Turns phone reminders on or off for this device. */
export function PushToggle({ lang }: { lang: Lang }) {
  const w = words(lang);
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setState(ios && !standalone ? "needs-home-screen" : "unsupported");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      if (Notification.permission === "denied") return setState("blocked");
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function turnOn() {
    setBusy(true);
    setMessage(null);
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(await pushPublicKey()) });
      if (!(await subscribePush(JSON.parse(JSON.stringify(sub))))) throw new Error("not saved");
      setState("on");
      const sent = await testPush();
      setMessage(sent ? w.remindersTestSent : w.remindersTestFailed);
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
    setState("off");
    setMessage(null);
    setBusy(false);
  }

  if (state === "loading") return null;
  return (
    <section className="card reminders">
      <h2>{w.remindersTitle}</h2>
      {state === "needs-home-screen" && <p className="meta">{w.remindersIos}</p>}
      {state === "unsupported" && <p className="meta">{w.remindersUnsupported}</p>}
      {state === "blocked" && <p className="meta">{w.remindersBlocked}</p>}
      {state === "off" && (
        <>
          <p className="meta">{w.remindersOffText}</p>
          <button onClick={turnOn} disabled={busy}>
            {busy ? w.remindersTurningOn : w.remindersTurnOn}
          </button>
        </>
      )}
      {state === "on" && (
        <div className="row">
          <p className="ok">{w.remindersOn}</p>
          <button className="link" onClick={turnOff} disabled={busy}>
            {w.remindersOff}
          </button>
        </div>
      )}
      {message && <p className="meta">{message}</p>}
    </section>
  );
}
