"use client";

import { useActionState } from "react";
import { login } from "../actions.ts";

export default function LoginPage() {
  const [error, action, pending] = useActionState(login, null);
  return (
    <div className="login">
      <h1>LFPH Digest</h1>
      <form action={action}>
        <input type="password" name="password" placeholder="Password" autoComplete="current-password" required autoFocus />
        <button disabled={pending}>{pending ? "Checking…" : "Open"}</button>
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  );
}
