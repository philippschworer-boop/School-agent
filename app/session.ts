import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appPassword, SESSION_COOKIE, validSession } from "../src/auth.ts";

/** Call at the top of every page and action that shows or changes data. */
export async function requireSession(): Promise<void> {
  const jar = await cookies();
  if (!validSession(jar.get(SESSION_COOKIE)?.value, appPassword())) redirect("/login");
}
