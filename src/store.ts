// Digests are kept as JSON, one per day, plus one memory file.
// On Vercel: a private Vercel Blob store connected to the project.
// Locally, without a Blob token: the .data/ folder.
//
// Blob reads are cached for up to a minute, so an overwritten file can be
// served stale. Every save therefore writes a new file named by time, and
// reads pick the newest one from a listing of the store.
//
// list() and put() are "advanced operations", of which the free plan has
// 2,000 a month. So the whole store is listed once and that listing is shared
// by every read for LISTING_MS (one page view used to list 8 to 10 times).
// A file named by time never changes, so its contents are kept in memory too.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { del, get, list, put } from "@vercel/blob";
import { emptyMemory, type Memory } from "./memory.ts";
import type { DigestRecord } from "./pipeline.ts";

const DIGESTS = "digests/";
const MEMORY = "memory/";
const DONE = "done/";
const LOCAL = join(process.cwd(), ".data");
const useBlob = () => Boolean(process.env.VERCEL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");
/** How many old versions of a file to keep behind the newest. */
const KEEP = 3;

const LISTING_MS = 30_000;
let listing: { at: number; paths: Set<string> } | null = null;
let listingLoad: Promise<Set<string>> | null = null;
const contents = new Map<string, unknown>();

/** Every pathname in the store, listed at most once per LISTING_MS. */
async function allPaths(): Promise<Set<string>> {
  if (listing && Date.now() - listing.at < LISTING_MS) return listing.paths;
  listingLoad ??= (async () => {
    const paths = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await list({ limit: 1000, cursor });
      for (const b of page.blobs) paths.add(b.pathname);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    listing = { at: Date.now(), paths };
    return paths;
  })().finally(() => {
    listingLoad = null;
  });
  return listingLoad;
}

/**
 * Call before a read that is about to be changed and saved (a tick, a family joining),
 * so it starts from the newest version even if another server saved one moments ago.
 */
export function beforeChange(): void {
  if (listing && Date.now() - listing.at > 2_000) listing = null;
}

async function pathsUnder(prefix: string): Promise<string[]> {
  return [...(await allPaths())].filter((p) => p.startsWith(prefix)).sort();
}

async function remove(paths: string[]): Promise<void> {
  if (!paths.length) return;
  await del(paths);
  for (const p of paths) listing?.paths.delete(p);
}

async function writeVersion(prefix: string, body: string): Promise<void> {
  if (!useBlob()) {
    await mkdir(join(LOCAL, prefix), { recursive: true });
    await writeFile(join(LOCAL, prefix, `${stamp()}.json`), body);
    return;
  }
  const path = `${prefix}${stamp()}.json`;
  await put(path, body, {
    access: "private",
    addRandomSuffix: false,
    contentType: "application/json",
  });
  const known = await allPaths();
  known.add(path);
  contents.set(path, JSON.parse(body));
  // Tidy up older versions (deleting is free); a failure here loses nothing.
  const old = (await pathsUnder(prefix)).reverse().slice(KEEP + 1);
  await remove(old).catch(() => undefined);
}

async function readLatest<T>(prefix: string, legacy?: string): Promise<T | null> {
  if (!useBlob()) {
    const names = (await readdir(join(LOCAL, prefix)).catch(() => [] as string[])).filter((n) => n.endsWith(".json")).sort();
    const last = names.at(-1);
    if (last) return JSON.parse(await readFile(join(LOCAL, prefix, last), "utf8")) as T;
    if (!legacy) return null;
    return readFile(join(LOCAL, legacy), "utf8").then((t) => JSON.parse(t) as T, () => null);
  }
  const all = await allPaths();
  const newest = (await pathsUnder(prefix)).at(-1) ?? (legacy && all.has(legacy) ? legacy : undefined);
  if (!newest) return null;
  if (contents.has(newest)) return structuredClone(contents.get(newest)) as T;
  const res = await get(newest, { access: "private" }).catch(() => null);
  if (!res || res.statusCode !== 200) return null;
  const value = JSON.parse(await new Response(res.stream).text()) as T;
  if (newest !== legacy) contents.set(newest, value);
  return structuredClone(value);
}

export async function saveDigest(record: DigestRecord): Promise<void> {
  await writeVersion(`${DIGESTS}${record.digestDate}/`, JSON.stringify(record));
}

export async function loadDigest(date: string): Promise<DigestRecord | null> {
  if (!isDate(date)) return null;
  // Digests saved before versioning live at digests/<date>.json.
  return readLatest<DigestRecord>(`${DIGESTS}${date}/`, `${DIGESTS}${date}.json`);
}

/** Dates with a stored digest, newest first. */
export async function listDigestDates(limit = 60): Promise<string[]> {
  let names: string[];
  if (!useBlob()) {
    names = await readdir(join(LOCAL, DIGESTS)).catch(() => []);
  } else {
    names = (await pathsUnder(DIGESTS)).map((p) => p.slice(DIGESTS.length));
  }
  return [...new Set(names.map((n) => n.split("/")[0].replace(/\.json$/, "")))]
    .filter(isDate)
    .sort()
    .reverse()
    .slice(0, limit);
}

export async function loadMemory(): Promise<Memory> {
  return (await readLatest<Memory>(MEMORY)) ?? emptyMemory();
}

export async function saveMemory(memory: Memory): Promise<void> {
  await writeVersion(MEMORY, JSON.stringify(memory));
}


const PUSH = "push/";

export interface PushState {
  /** Keys that identify this app to the phone's push service. Made on first use. */
  vapid: { publicKey: string; privateKey: string } | null;
  /** familyId is missing on phones subscribed before families existed: those belong to the owner. */
  subscriptions: { endpoint: string; keys: { p256dh: string; auth: string }; addedAt: string; familyId?: string }[];
}

export async function loadPush(): Promise<PushState> {
  return (await readLatest<PushState>(PUSH)) ?? { vapid: null, subscriptions: [] };
}

export async function savePush(state: PushState): Promise<void> {
  await writeVersion(PUSH, JSON.stringify(state));
}

const CLASS = "class/";

export interface Family {
  id: string;
  /** Language of the app and the digest for this family. English when missing. */
  lang?: "en" | "fr";
  /** The child's first name, as the family typed it. */
  child: string;
  joinedAt: string;
}

export interface ClassState {
  /** The code in the class invite link. A new code stops the old link from working. */
  inviteCode: string;
  families: Family[];
}

export async function loadClass(): Promise<ClassState | null> {
  return readLatest<ClassState>(CLASS);
}

export async function saveClass(state: ClassState): Promise<void> {
  await writeVersion(CLASS, JSON.stringify(state));
}

/** Ticks of one family. The owner's ticks from before families existed live under done/. */
/** A family's ticks: checklist item id → when it was ticked (ISO time; "" if ticked before times were kept). */
export type Ticks = Record<string, string>;

export async function loadTicks(familyId: string): Promise<Ticks> {
  let raw = await readLatest<string[] | Ticks>(`ticks/${familyId}/`);
  if (!raw && familyId === "owner") raw = await readLatest<string[]>(DONE);
  if (!raw) return {};
  return Array.isArray(raw) ? Object.fromEntries(raw.map((id) => [id, ""])) : raw;
}

export async function saveTicks(familyId: string, ticks: Ticks): Promise<void> {
  await writeVersion(`ticks/${familyId}/`, JSON.stringify(Object.fromEntries(Object.entries(ticks).slice(-1000))));
}

const EVENING = "evening/";

/** The last school-evening update that finished: its date, and when. */
export interface EveningState {
  date: string;
  at: string;
  /** false when the run failed; the retry crons then try again. Missing on older saves, which were all successes. */
  done?: boolean;
  /** Phones the reminder reached, and which reminder it was (null: a quiet evening). */
  pushed?: number;
  kind?: string | null;
  messages?: number;
  error?: string;
}

export async function loadEvening(): Promise<EveningState | null> {
  return readLatest<EveningState>(EVENING);
}

export async function saveEvening(state: EveningState): Promise<void> {
  await writeVersion(EVENING, JSON.stringify(state));
}

const SCHOOL = "school/";

/** The canteen menu and the school calendar, read from the school's website. */
export interface SchoolInfo {
  menu?: { source: string; fetchedAt: string; days: { date: string; dishes: string }[] };
  calendar?: {
    source: string;
    fetchedAt: string;
    firstDay: string | null;
    lastDay: string | null;
    breaks: { from: string; to: string; label: string }[];
  };
}

export async function loadSchoolInfo(): Promise<SchoolInfo> {
  return (await readLatest<SchoolInfo>(SCHOOL)) ?? {};
}

export async function saveSchoolInfo(info: SchoolInfo): Promise<void> {
  await writeVersion(SCHOOL, JSON.stringify(info));
}

const SEEN = "seen/";
const seenNow = new Set<string>();

/** Notes the day a family last opened the app: one empty file per family, named by the day. */
export async function markSeen(familyId: string, day: string): Promise<void> {
  const key = `${familyId}/${day}`;
  if (seenNow.has(key)) return;
  seenNow.add(key);
  const prefix = `${SEEN}${familyId}/`;
  if (!useBlob()) {
    await mkdir(join(LOCAL, prefix), { recursive: true });
    await writeFile(join(LOCAL, prefix, `${day}.json`), "{}");
    return;
  }
  const old = await pathsUnder(prefix);
  if (old.includes(`${prefix}${day}.json`)) return;
  await put(`${prefix}${day}.json`, "{}", { access: "private", addRandomSuffix: false, contentType: "application/json" });
  (await allPaths()).add(`${prefix}${day}.json`);
  await remove(old).catch(() => undefined);
}

/** The last day each family opened the app, by family id. */
export async function lastSeen(): Promise<Record<string, string>> {
  const paths: string[] = [];
  if (!useBlob()) {
    for (const id of await readdir(join(LOCAL, SEEN)).catch(() => [] as string[])) {
      for (const n of await readdir(join(LOCAL, SEEN, id)).catch(() => [] as string[])) paths.push(`${SEEN}${id}/${n}`);
    }
  } else {
    paths.push(...(await pathsUnder(SEEN)));
  }
  const out: Record<string, string> = {};
  for (const p of paths) {
    const m = /^seen\/([^/]+)\/(\d{4}-\d{2}-\d{2})\.json$/.exec(p);
    if (m && (!out[m[1]] || m[2] > out[m[1]])) out[m[1]] = m[2];
  }
  return out;
}

/** Deletes what is kept for one family: ticks, last visit and phone reminders. */
export async function forgetFamily(familyId: string): Promise<void> {
  if (!familyId || familyId === "owner" || familyId.includes("/")) return;
  const push = await loadPush();
  if (push.subscriptions.some((s) => s.familyId === familyId)) {
    await savePush({ ...push, subscriptions: push.subscriptions.filter((s) => s.familyId !== familyId) });
  }
  for (const prefix of [`ticks/${familyId}/`, `${SEEN}${familyId}/`]) {
    if (!useBlob()) {
      const { rm } = await import("node:fs/promises");
      await rm(join(LOCAL, prefix), { recursive: true, force: true });
      continue;
    }
    await remove(await pathsUnder(prefix));
  }
}
