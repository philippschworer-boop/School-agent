"use client";

import { useEffect, useState } from "react";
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
export function PushToggle() {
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
      setMessage(sent ? "Sent a test reminder to this phone." : "Turned on, but the test reminder didn't go out.");
    } catch {
      setMessage("Couldn't turn reminders on. Try again in a moment.");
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
      <h2>🔔 Reminders on this phone</h2>
      {state === "needs-home-screen" && (
        <p className="meta">
          On iPhone, open this page in Safari, tap Share, then <strong>Add to Home Screen</strong>. Open School from your home screen and turn reminders on
          there.
        </p>
      )}
      {state === "unsupported" && <p className="meta">This browser can't show reminders. Try Chrome on Android, or Safari after adding the app to your home screen.</p>}
      {state === "blocked" && <p className="meta">Notifications are blocked for this site. Allow them in your phone's settings, then reload.</p>}
      {state === "off" && (
        <>
          <p className="meta">Get tomorrow's plan at 6 PM and a nudge at 7 AM, only on days with something special.</p>
          <button onClick={turnOn} disabled={busy}>
            {busy ? "Turning on…" : "Turn on reminders"}
          </button>
        </>
      )}
      {state === "on" && (
        <div className="row">
          <p className="ok">On for this phone: 6 PM plan and 7 AM nudge.</p>
          <button className="link" onClick={turnOff} disabled={busy}>
            Turn off
          </button>
        </div>
      )}
      {message && <p className="meta">{message}</p>}
    </section>
  );
}
