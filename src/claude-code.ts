// Runs the extraction through the Claude Code CLI (`claude -p`) instead of the
// API, so it uses the Claude subscription that Claude Code is signed in with.
// No API key needed: run `claude` once and log in.

import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import * as z from "zod/v4";
import { Extraction } from "./schema.ts";

export interface ClaudeCodeOptions {
  /** Path to the CLI; default `claude` on PATH. */
  bin?: string;
  model?: string;
  timeoutMs?: number;
}

export class ClaudeCodeError extends Error {}

/** The CLI's validator rejects the draft-2020-12 `$schema` marker that zod adds. */
export function extractionJsonSchema(): Record<string, unknown> {
  const { $schema: _, ...schema } = z.toJSONSchema(Extraction) as Record<string, unknown>;
  return schema;
}

export function claudeCodeArgs(systemPrompt: string, model: string): string[] {
  return [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify(extractionJsonSchema()),
    "--system-prompt", systemPrompt,
    "--model", model,
    "--tools", "", // reading mail needs no tools; the messages are in the prompt
    "--strict-mcp-config",
    "--setting-sources", "",
    "--no-session-persistence",
    "--max-turns", "3",
  ];
}

/** Parses the CLI's JSON result; throws with the CLI's own message when there is no structured output. */
export function parseClaudeCodeResult(stdout: string): Extraction {
  let out: { is_error?: boolean; result?: string; structured_output?: unknown };
  try {
    out = JSON.parse(stdout);
  } catch {
    throw new ClaudeCodeError(`Claude Code did not return JSON: ${stdout.slice(0, 300)}`);
  }
  if (out.structured_output === undefined) {
    throw new ClaudeCodeError(`Claude Code returned no structured output: ${String(out.result ?? "").slice(0, 300)}`);
  }
  return Extraction.parse(out.structured_output);
}

export function extractWithClaudeCode(systemPrompt: string, userPrompt: string, opts: ClaudeCodeOptions = {}): Promise<Extraction> {
  const args = claudeCodeArgs(systemPrompt, opts.model ?? "opus");
  return new Promise((resolve, reject) => {
    // Run from a neutral folder so no project hooks, CLAUDE.md or MCP config load.
    const child = spawn(opts.bin ?? "claude", args, { cwd: tmpdir(), stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGINT"), opts.timeoutMs ?? 10 * 60_000);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new ClaudeCodeError(`Could not start Claude Code (${e.message}). Install it and run \`claude\` once to log in.`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        resolve(parseClaudeCodeResult(stdout));
      } catch (e) {
        if (code === 0) return reject(e);
        let detail = (stderr || stdout).slice(0, 500);
        try {
          detail = String(JSON.parse(stdout).result ?? detail);
        } catch {}
        reject(new ClaudeCodeError(`Claude Code exited with ${code}: ${detail}`));
      }
    });
    child.stdin.end(userPrompt);
  });
}
