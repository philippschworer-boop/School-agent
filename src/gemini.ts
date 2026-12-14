// Runs the extraction on Google's Gemini API, which has a free tier.
// Get a key at https://aistudio.google.com/apikey and set GEMINI_API_KEY.

import { GoogleGenAI } from "@google/genai";
import { Extraction } from "./schema.ts";
import { extractionJsonSchema } from "./claude-code.ts";
import type { SchoolMessage } from "./types.ts";

/** A text or inline-file part of a Gemini request. */
export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

/**
 * The cheapest stable model ($0.25 in / $1.50 out per 1M tokens, paid tier, Dec 2026).
 * Override with GEMINI_MODEL.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
/**
 * Only used after the cheapest model failed every retry: busy (503), rate-limited (429)
 * or not offered to this key (404). Cheapest first: 3.5 Flash-Lite $0.30/$2.50,
 * 3 Flash Preview $0.50/$3.00, 3.5 Flash $1.50/$9.00.
 */
export const GEMINI_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.5-flash"];
/**
 * Reading the emails is the one job where a slip means a missed day, so it starts
 * one step up: 3.5 Flash-Lite ($0.30/$2.50). The cheapest model skipped days of a
 * weekly plan. Translation and the menu stay on the cheapest.
 * Override with GEMINI_EXTRACT_MODEL (GEMINI_MODEL still wins).
 */
export const EXTRACT_GEMINI_MODEL = process.env.GEMINI_EXTRACT_MODEL || "gemini-3.5-flash-lite";
/** Waits before each retry of the first (cheapest) model; other models get one quick retry. */
const FIRST_MODEL_WAITS = [2000, 10000, 30000];

export class GeminiError extends Error {}

export interface GeminiClient {
  models: Pick<GoogleGenAI["models"], "generateContent">;
}

export interface GeminiOptions {
  model?: string;
  apiKey?: string;
  client?: GeminiClient;
  sleep?: (ms: number) => Promise<void>;
}

export async function extractWithGemini(
  systemPrompt: string,
  userPrompt: string,
  opts: GeminiOptions = {},
  messages: SchoolMessage[] = [],
): Promise<Extraction> {
  return geminiJson(systemPrompt, withMedia(userPrompt, messages), extractionJsonSchema(), parseGeminiText, {
    ...opts,
    model: opts.model ?? EXTRACT_GEMINI_MODEL,
  });
}

/** The prompt, followed by each photo or scanned PDF, labelled with the message it came with. */
export function withMedia(userPrompt: string, messages: SchoolMessage[]): string | GeminiPart[] {
  const media = messages.flatMap((m) => (m.media ?? []).map((f) => ({ id: m.id, f })));
  if (media.length === 0) return userPrompt;
  return [
    { text: userPrompt },
    ...media.flatMap(({ id, f }): GeminiPart[] => [
      { text: `--- Attachment "${f.name}" of message ${id} (${f.mimeType.startsWith("image/") ? "photo" : "scanned PDF"}) ---` },
      { inlineData: { mimeType: f.mimeType, data: f.data } },
    ]),
  ];
}

/** One JSON answer from Gemini, retrying busy models and falling back to others. */
export async function geminiJson<T>(
  systemPrompt: string,
  userPrompt: string | GeminiPart[],
  schema: unknown,
  parse: (text: string | undefined, finishReason?: string) => T,
  opts: GeminiOptions = {},
): Promise<T> {
  const client = opts.client ?? new GoogleGenAI({ apiKey: opts.apiKey ?? process.env.GEMINI_API_KEY });
  const first = opts.model ?? DEFAULT_GEMINI_MODEL;
  const models = [first, ...GEMINI_FALLBACKS.filter((m) => m !== first)];
  const wait = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const failures: string[] = [];
  for (const model of models) {
    const waits = model === first ? FIRST_MODEL_WAITS : [2000];
    for (let attempt = 0; attempt <= waits.length; attempt++) {
      try {
        const response = await client.models.generateContent({
          model,
          contents: typeof userPrompt === "string" ? userPrompt : [{ role: "user", parts: userPrompt }],
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            responseJsonSchema: schema,
            temperature: 0,
          },
        });
        return parse(response.text, response.candidates?.[0]?.finishReason);
      } catch (e) {
        const status = statusOf(e);
        if (status === undefined || !RETRYABLE.has(status)) throw e;
        failures.push(`${model}: ${status}`);
        if (status === 404) break; // not offered to this key; retrying won't help
        if (attempt < waits.length) await wait(waits[attempt]);
      }
    }
  }
  throw new GeminiError(`Every Gemini model was busy or unavailable (${failures.join(", ")}). Try again in a few minutes.`);
}

const RETRYABLE = new Set([404, 429, 500, 503]);

/** The SDK's ApiError carries `status`; fall back to the code in the JSON message. */
export function statusOf(e: unknown): number | undefined {
  const err = e as { status?: unknown; message?: unknown };
  if (typeof err?.status === "number") return err.status;
  const m = typeof err?.message === "string" ? err.message.match(/"code"\s*:\s*(\d{3})/) : null;
  return m ? Number(m[1]) : undefined;
}

/** Gemini may ignore parts of the schema it doesn't support, so the reply is always checked with zod. */
export function parseGeminiText(text: string | undefined, finishReason?: string): Extraction {
  if (finishReason === "MAX_TOKENS") throw new GeminiError("Gemini's answer was cut off; too many messages for one run.");
  if (!text) throw new GeminiError(`Gemini returned no answer${finishReason ? ` (${finishReason})` : ""}.`);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new GeminiError("Gemini's answer was not valid JSON.");
  }
  const parsed = Extraction.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new GeminiError(`Gemini's answer did not match the schema at ${first?.path.join(".") || "root"}: ${first?.message}`);
  }
  return parsed.data;
}
