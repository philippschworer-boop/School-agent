// Load memory, run, save the digest and the new memory. Used by the web app,
// the cron route and the CLI.

import type { Config } from "./config.ts";
import { getClass, sameChild } from "./families.ts";
import { runDigest, type DigestRecord, type RunOptions } from "./pipeline.ts";
import { beforeChange, listDigestDates, loadDigest, loadMemory, loadSchoolInfo, saveDigest, saveMemory, saveSchoolInfo, type SchoolInfo } from "./store.ts";
import { noSchoolOn, refreshSchoolInfo } from "./schoolsite.ts";
import { translateToFrench, visibleTexts } from "./translate.ts";
import { usefulNotes } from "./notes.ts";

export async function runAndSave(cfg: Config, date: string, opts: Omit<RunOptions, "memory"> = {}): Promise<DigestRecord> {
  // Every family's child goes into the child list, so the model can tell
  // "Bibou goes home with Léa" apart from class-wide news.
  const cls = await getClass(cfg.family.children[0]?.name ?? "Our child");
  const extra = cls.families.filter((f) => !cfg.family.children.some((c) => sameChild(c.name, f.child)));
  const withFamilies: Config = { ...cfg, family: { ...cfg.family, children: [...cfg.family.children, ...extra.map((f) => ({ name: f.child, aliases: [] }))] } };
  // The canteen menu and school calendar from the school's website (only re-read when they change).
  let school = await loadSchoolInfo().catch(() => ({}) as SchoolInfo);
  const schoolNotes: string[] = [];
  if (cfg.backend === "gemini") {
    const r = await refreshSchoolInfo(school, date, { model: cfg.model });
    if (r.info !== school) await saveSchoolInfo(r.info).catch((e) => console.error("Saving school info failed:", e));
    school = r.info;
    schoolNotes.push(...r.notes);
  }
  beforeChange();
  const { record, memory } = await runDigest(withFamilies, date, { ...opts, memory: await loadMemory(), noSchool: noSchoolOn(school) });
  record.notes.push(...schoolNotes);
  // French for French-speaking families. Reuses earlier translations; if
  // Gemini is unavailable the digest simply stays in English.
  // Drop notes that only repeat the title or say nothing is needed, before
  // translating, so the French never carries them.
  for (const c of record.extraction.calendar) c.notes = usefulNotes(c.topic, c.notes, c.location) ?? "";
  if (cfg.backend === "gemini") {
    const latest = (await listDigestDates().catch(() => []))[0];
    const known = (latest ? (await loadDigest(latest).catch(() => null))?.fr : undefined) ?? {};
    const missing = visibleTexts(record).filter((t) => !(t in known));
    const fresh = await translateToFrench(missing, { model: cfg.model }).catch((e) => {
      console.error("French translation failed:", e instanceof Error ? e.message : e);
      return {};
    });
    record.fr = { ...known, ...fresh };
  }
  // Memory first: if saving the digest fails, the next run still knows what it read.
  await saveMemory(memory);
  await saveDigest(record);
  console.log(`Digest ${date}: read ${record.messages.length} new email(s); remembering ${memory.prep.length} to-dos, ${memory.calendar.length} events, ${memory.questions.length} questions.`);
  return record;
}
