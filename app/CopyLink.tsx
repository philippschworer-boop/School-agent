"use client";

import { useState } from "react";
import { words, type Lang } from "./i18n.ts";

export function CopyLink({ url, lang }: { url: string; lang: Lang }) {
  const w = words(lang);
  const [copied, setCopied] = useState(false);
  async function share() {
    if (navigator.share) {
      await navigator.share({ title: "LFPH Digest", text: w.shareText, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="copy">
      <code>{url}</code>
      <button onClick={share}>{copied ? w.copied : w.share}</button>
    </div>
  );
}
