// Load memory, run, save the digest and the new memory. Used by the web app,
// the cron route and the CLI.

import type { Config } from "./config.ts";
import { runDigest, type DigestRecord, type RunOptions } from "./pipeline.ts";
import { loadMemory, saveDigest, saveMemory } from "./store.ts";

export async function runAndSave(cfg: Config, date: string, opts: Omit<RunOptions, "memory"> = {}): Promise<DigestRecord> {
  const { record, memory } = await runDigest(cfg, date, { ...opts, memory: await loadMemory() });
  // Memory first: if saving the digest fails, the next run still knows what it read.
  await saveMemory(memory);
  await saveDigest(record);
  console.log(`Digest ${date}: read ${record.messages.length} new email(s); remembering ${memory.prep.length} to-dos, ${memory.calendar.length} events, ${memory.questions.length} questions.`);
  return record;
}
