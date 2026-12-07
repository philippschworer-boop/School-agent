"use client";

import { useActionState } from "react";
import { join } from "../../actions.ts";
import { words, type Lang } from "../../i18n.ts";

export function JoinForm({ code, lang }: { code: string; lang: Lang }) {
  const [error, action, pending] = useActionState(join, null);
  const w = words(lang);
  return (
    <form action={action}>
      <input type="hidden" name="code" value={code} />
      <input type="hidden" name="lang" value={lang} />
      <input type="text" name="child" placeholder={w.joinPlaceholder} autoComplete="off" required autoFocus maxLength={40} />
      <button disabled={pending}>{pending ? w.joining : w.join}</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
