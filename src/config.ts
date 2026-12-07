import { readFileSync } from "node:fs";
import { BACKENDS, type Backend } from "./extract.ts";
import type { ImapConfig } from "./ingest/sources.ts";
import type { Child, FamilyContext } from "./types.ts";

export interface Config {
  family: FamilyContext;
  senders: string[];
  imap: ImapConfig | null;
  smtp: { host: string; port: number; user: string; password: string; from: string; to: string[] } | null;
  backend: Backend;
  model: string | undefined;
  /** Calendar writes are not built yet; this stays false and only a dry-run plan is shown. */
  calendarSyncEnabled: false;
  /** INCLUDE_CLASSDOJO=1 reads ClassDojo emails too. Off by default. */
  includeClassDojo: boolean;
}

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** CHILDREN format: "Mia: Year 3, Oak Class, Mrs Patel; Leo: Reception, Acorns" */
export function parseChildren(v: string | undefined): Child[] {
  return (v ?? "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry) => {
      const [name, rest = ""] = entry.split(":");
      return { name: name.trim(), aliases: list(rest) };
    });
}

/** Minimal .env reader; real environment variables win. */
export function loadEnvFile(path: string): void {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  if (env.CALENDAR_SYNC_ENABLED === "true") {
    throw new Error("CALENDAR_SYNC_ENABLED=true is not supported yet: calendar writes are not built. Leave it unset.");
  }
  // On Vercel there is no logged-in Claude Code, so only the API works there.
  const onVercel = Boolean(env.VERCEL);
  const requested = env.LLM_BACKEND || env.CLAUDE_BACKEND;
  const backend = (requested ??
    (env.GEMINI_API_KEY ? "gemini" : env.ANTHROPIC_API_KEY || onVercel ? "api" : "claude-code")) as Backend;
  if (!BACKENDS.includes(backend)) {
    throw new Error(`LLM_BACKEND must be one of ${BACKENDS.join(", ")}; got "${backend}".`);
  }
  if (onVercel && backend === "claude-code") {
    throw new Error("LLM_BACKEND=claude-code does not work on Vercel; set GEMINI_API_KEY or ANTHROPIC_API_KEY instead.");
  }
  if (backend === "gemini" && !env.GEMINI_API_KEY) {
    throw new Error("Set GEMINI_API_KEY (from aistudio.google.com/apikey) to use Gemini.");
  }
  const imap =
    env.IMAP_USER && env.IMAP_PASSWORD
      ? {
          host: env.IMAP_HOST ?? "imap.gmail.com",
          port: Number(env.IMAP_PORT ?? 993),
          user: env.IMAP_USER.trim(),
          password: googleAppPassword(env.IMAP_PASSWORD),
          mailbox: env.IMAP_MAILBOX ?? "INBOX",
        }
      : null;
  const smtp =
    env.SMTP_USER && env.SMTP_PASSWORD && env.DIGEST_TO
      ? {
          host: env.SMTP_HOST ?? "smtp.gmail.com",
          port: Number(env.SMTP_PORT ?? 465),
          user: env.SMTP_USER.trim(),
          password: googleAppPassword(env.SMTP_PASSWORD),
          from: env.DIGEST_FROM ?? env.SMTP_USER,
          to: list(env.DIGEST_TO),
        }
      : null;
  return {
    family: {
      timeZone: env.TIMEZONE ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
      children: parseChildren(env.CHILDREN),
      rules: env.FAMILY_RULES?.trim() || undefined,
    },
    senders: list(env.SCHOOL_SENDERS),
    imap,
    smtp,
    backend,
    model: (backend === "gemini" ? env.GEMINI_MODEL : env.SCHOOL_AGENT_MODEL) || undefined,
    calendarSyncEnabled: false,
    includeClassDojo: /^(1|true|yes)$/i.test(env.INCLUDE_CLASSDOJO ?? ""),
  };
}

/**
 * Google shows app passwords as "abcd efgh ijkl mnop". The spaces (and any quotes
 * pasted around the value) are not part of the password, so remove them.
 */
export function googleAppPassword(raw: string): string {
  return raw.trim().replace(/^(["'])(.*)\1$/s, "$2").replace(/\s+/g, "");
}
