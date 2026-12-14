"use client";

import { useActionState } from "react";
import { resendReminder, runNow } from "./actions.ts";

export function ResendForm() {
  const [result, action, pending] = useActionState(resendReminder, null);
  return (
    <form action={action} className="run">
      <button className="link" disabled={pending}>
        {pending ? "Sending…" : "Send tonight's reminder again"}
      </button>
      {result && <p className="meta">{result}</p>}
    </form>
  );
}

export function RunForm({ date }: { date: string }) {
  const [error, action, pending] = useActionState(runNow, null);
  return (
    <form action={action} className="run">
      <div className="row">
        <input type="date" name="date" defaultValue={date} aria-label="Day" />
        <select name="days" defaultValue="3" aria-label="How far back to read">
          <option value="1">That day only</option>
          <option value="3">Last 3 days</option>
          <option value="7">Last 7 days</option>
          <option value="14">Last 14 days</option>
          <option value="31">Last 31 days</option>
        </select>
      </div>
      <label className="reread">
        <input type="checkbox" name="startOver" /> Start over: forget what it
        knows and re-read the last month
      </label>
      <button disabled={pending}>
        {pending ? "Reading mail… (up to a minute)" : "Update now"}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
