import { createHash } from "node:crypto";

/** Stable id for a checklist item, so a tick survives new runs that produce the same item. */
export function checkId(date: string | null, child: string | null, text: string): string {
  const norm = text.toLowerCase().replace(/[^\p{L}\p{N}:/.]+/gu, " ").trim();
  return createHash("sha256").update(`${date ?? ""}|${(child ?? "").toLowerCase()}|${norm}`).digest("hex").slice(0, 16);
}
