import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { Extraction } from "./schema.ts";
import { SYSTEM_PROMPT, buildUserPrompt, type KnownEvent } from "./prompt.ts";
import { extractWithClaudeCode } from "./claude-code.ts";
import { extractWithGemini } from "./gemini.ts";
import type { FamilyContext, SchoolMessage } from "./types.ts";

export const DEFAULT_MODEL = "claude-opus-5-5";

export type Backend = "api" | "claude-code" | "gemini";
export const BACKENDS: Backend[] = ["api", "claude-code", "gemini"];

export interface ExtractOptions {
  /**
   * "api": Anthropic API key or `ant auth login`. "claude-code": the `claude` CLI and its subscription login.
   * "gemini": Google's Gemini API (GEMINI_API_KEY), which has a free tier.
   */
  backend?: Backend;
  model?: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  client?: Pick<Anthropic, "beta">;
  /** Events already remembered from earlier emails, so the model can tell when one moves. */
  known?: KnownEvent[];
}

export class ExtractionError extends Error {}

export function emptyExtraction(): Extraction {
  return { today: [], prep: [], calendar: [], needs_confirmation: [], ignored_sources: [] };
}

/** One structured-output call over the whole day's messages. */
export async function extract(
  digestDate: string,
  family: FamilyContext,
  messages: SchoolMessage[],
  opts: ExtractOptions = {},
): Promise<Extraction> {
  if (messages.length === 0) return emptyExtraction();
  if (opts.backend === "claude-code") {
    return extractWithClaudeCode(SYSTEM_PROMPT, buildUserPrompt(digestDate, family, messages, opts.known), { model: opts.model });
  }
  if (opts.backend === "gemini") {
    return extractWithGemini(SYSTEM_PROMPT, buildUserPrompt(digestDate, family, messages, opts.known), { model: opts.model }, messages);
  }
  const client = opts.client ?? new Anthropic();

  const response = await client.beta.messages.parse({
    model: opts.model ?? DEFAULT_MODEL,
    max_tokens: 16000,
    // Opus 5.5 defaults to medium; dates and owners are what matter here, so be explicit.
    output_config: { effort: opts.effort ?? "high", format: betaZodOutputFormat(Extraction) },
    // If a safety classifier declines (unlikely for school mail), rerun on the recommended model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: buildUserPrompt(digestDate, family, messages, opts.known) }],
  });

  if (response.stop_reason === "refusal") {
    throw new ExtractionError(`Model declined: ${response.stop_details?.category ?? "unknown"}`);
  }
  if (response.stop_reason === "max_tokens") {
    throw new ExtractionError("Output was cut off at max_tokens; too many messages for one run.");
  }
  if (!response.parsed_output) throw new ExtractionError("Model returned no parsable output.");
  return response.parsed_output;
}
