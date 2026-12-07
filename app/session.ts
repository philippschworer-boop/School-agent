import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appPassword, makeSession, readSession, SESSION_COOKIE, SESSION_MAX_AGE, type SessionData } from "../src/auth.ts";
import { loadConfig } from "../src/config.ts";
import { getClass, OWNER } from "../src/families.ts";
import type { Family } from "../src/store.ts";

export interface Viewer {
  family: Family;
  admin: boolean;
}

/** The owner's child, from CHILDREN ("Theo: MS, ..."). */
export function ownerChild(): string {
  return loadConfig().family.children[0]?.name ?? "Our child";
}

/** Call at the top of every page and action that shows or changes data. */
export async function requireSession(): Promise<Viewer> {
  const jar = await cookies();
  const data = readSession(jar.get(SESSION_COOKIE)?.value, appPassword());
  if (!data) redirect("/login");
  const state = await getClass(ownerChild());
  const family = state.families.find((f) => f.id === data.f);
  // A family the owner removed is logged out.
  if (!family) redirect("/login");
  return { family, admin: data.a || data.f === OWNER };
}

export async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireSession();
  if (!viewer.admin) redirect("/");
  return viewer;
}

export async function startSession(data: SessionData): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, makeSession(data, appPassword()), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}
