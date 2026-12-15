// The class and its families. One deployment serves one class: everyone gets
// the same digest, and each family sees its own ticks and the items that are
// about its own child (taking the class mascot home, its own birthday).

import { randomBytes } from "node:crypto";
import type { DigestRecord } from "./pipeline.ts";
import { beforeChange, loadClass, saveClass, type ClassState, type Family } from "./store.ts";

export const OWNER = "owner";

const newCode = () => randomBytes(9).toString("base64url");

/** Compares first names loosely: "Théo", "theo" and "Theo M." are the same child. */
export function sameChild(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .trim()
      .split(/[\s.,]+/)[0];
  return norm(a) !== "" && norm(a) === norm(b);
}

/** The class, created on first use with the owner's family (from CHILDREN). */
export async function getClass(ownerChild: string): Promise<ClassState> {
  const state = await loadClass();
  if (state) return state;
  const fresh: ClassState = { inviteCode: newCode(), families: [{ id: OWNER, child: ownerChild, joinedAt: new Date().toISOString() }] };
  await saveClass(fresh);
  return fresh;
}

/** Joins with a child's first name. A second parent typing the same name joins the same family. */
export async function joinClass(ownerChild: string, code: string, child: string, lang: "en" | "fr" = "en"): Promise<Family | null> {
  const name = child.trim().slice(0, 40);
  if (!name) return null;
  beforeChange();
  const state = await getClass(ownerChild);
  if (code !== state.inviteCode) return null;
  const existing = state.families.find((f) => sameChild(f.child, name));
  if (existing) return existing;
  const family: Family = { id: randomBytes(6).toString("base64url"), child: name, joinedAt: new Date().toISOString(), lang };
  await saveClass({ ...state, families: [...state.families, family] });
  return family;
}

export async function setFamilyLang(ownerChild: string, id: string, lang: "en" | "fr"): Promise<void> {
  beforeChange();
  const state = await getClass(ownerChild);
  await saveClass({ ...state, families: state.families.map((f) => (f.id === id ? { ...f, lang } : f)) });
}

export async function removeFamily(ownerChild: string, id: string): Promise<void> {
  if (id === OWNER) return;
  beforeChange();
  const state = await getClass(ownerChild);
  await saveClass({ ...state, families: state.families.filter((f) => f.id !== id) });
}

export async function newInviteCode(ownerChild: string): Promise<string> {
  beforeChange();
  const state = await getClass(ownerChild);
  const inviteCode = newCode();
  await saveClass({ ...state, inviteCode });
  return inviteCode;
}

/**
 * The digest as one family sees it: everything for the whole class, plus what
 * is about their own child. Items about another child are left out.
 */
export function forFamily(record: DigestRecord, child: string): DigestRecord {
  const mine = (c: string | null) => !c || sameChild(c, child);
  const x = record.extraction;
  return {
    ...record,
    extraction: {
      ...x,
      today: x.today.filter((i) => mine(i.child)),
      prep: x.prep.filter((i) => mine(i.child)),
      calendar: x.calendar.filter((i) => mine(i.child)),
      needs_confirmation: x.needs_confirmation.filter((i) => mine(i.child)),
    },
  };
}
