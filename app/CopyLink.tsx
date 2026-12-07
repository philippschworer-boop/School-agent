"use client";

import { useState } from "react";

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    if (navigator.share) {
      await navigator.share({ title: "School", text: "Tomorrow's school plan and what to pack, from the class emails:", url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="copy">
      <code>{url}</code>
      <button onClick={share}>{copied ? "Copied" : "Share link"}</button>
    </div>
  );
}
