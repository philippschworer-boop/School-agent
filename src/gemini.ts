// Runs the extraction on Google's Gemini API, which has a free tier.
// Get a key at https://aistudio.google.com/apikey and set GEMINI_API_KEY.

import { GoogleGenAI } from "@google/genai";
import { Extraction } from "./schema.ts";
import { extractionJsonSchema } from "./claude-code.ts";

/** On the Gemini free tier. Override with GEMINI_MODEL. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export class GeminiError extends Error {}

export interface GeminiClient {
  models: Pick<GoogleGenAI["models"], "generateContent">;
}

export async function extractWithGemini(
  systemPrompt: string,
  userPrompt: string,
  opts: { model?: string; apiKey?: string; client?: GeminiClient } = {},
): Promise<Extraction> {
  const client = opts.client ?? new GoogleGenAI({ apiKey: opts.apiKey ?? process.env.GEMINI_API_KEY });
  const response = await client.models.generateContent({
    model: opts.model ?? DEFAULT_GEMINI_MODEL,
    contents: userPrompt,
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: "application/json",
      responseJsonSchema: extractionJsonSchema(),
      temperature: 0,
    },
  });
  return parseGeminiText(response.text, response.candidates?.[0]?.finishReason);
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
