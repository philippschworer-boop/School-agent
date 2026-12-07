// Digests are kept as JSON, one per day: digests/YYYY-MM-DD.json
// On Vercel: a private Vercel Blob store connected to the project.
// Locally, without a Blob token: the .data/ folder.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { get, list, put } from "@vercel/blob";
import type { DigestRecord } from "./pipeline.ts";

const PREFIX = "digests/";
const LOCAL_DIR = join(process.cwd(), ".data", "digests");
const path = (date: string) => `${PREFIX}${date}.json`;
const useBlob = () => Boolean(process.env.VERCEL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export async function saveDigest(record: DigestRecord): Promise<void> {
  const body = JSON.stringify(record);
  if (!useBlob()) {
    await mkdir(LOCAL_DIR, { recursive: true });
    await writeFile(join(LOCAL_DIR, `${record.digestDate}.json`), body);
    return;
  }
  await put(path(record.digestDate), body, {
    access: "private",
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
}

export async function loadDigest(date: string): Promise<DigestRecord | null> {
  if (!isDate(date)) return null;
  if (!useBlob()) {
    try {
      return JSON.parse(await readFile(join(LOCAL_DIR, `${date}.json`), "utf8"));
    } catch {
      return null;
    }
  }
  const res = await get(path(date), { access: "private" });
  if (!res || res.statusCode !== 200) return null;
  return JSON.parse(await new Response(res.stream).text()) as DigestRecord;
}

/** Dates with a stored digest, newest first. */
export async function listDigestDates(limit = 60): Promise<string[]> {
  let names: string[];
  if (!useBlob()) {
    names = await readdir(LOCAL_DIR).catch(() => []);
  } else {
    const { blobs } = await list({ prefix: PREFIX, limit: 1000 });
    names = blobs.map((b) => b.pathname.slice(PREFIX.length));
  }
  return names
    .map((n) => n.replace(/\.json$/, ""))
    .filter(isDate)
    .sort()
    .reverse()
    .slice(0, limit);
}
