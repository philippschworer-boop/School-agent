"use client";

import { useActionState } from "react";
import { join } from "../../actions.ts";

export function JoinForm({ code }: { code: string }) {
  const [error, action, pending] = useActionState(join, null);
  return (
    <form action={action}>
      <input type="hidden" name="code" value={code} />
      <input type="text" name="child" placeholder="Your child's first name" autoComplete="off" required autoFocus maxLength={40} />
      <button disabled={pending}>{pending ? "Joining…" : "Join"}</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
