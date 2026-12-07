"use client";

import { useActionState } from "react";
import { runNow } from "./actions.ts";

export function RunForm({ date }: { date: string }) {
  const [error, action, pending] = useActionState(runNow, null);
  return (
    <form action={action} className="run">
      <input type="date" name="date" defaultValue={date} aria-label="Day" />
      <button disabled={pending}>{pending ? "Reading mail… (up to a minute)" : "Run now"}</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
