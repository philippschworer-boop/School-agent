// Later the same evening: runs the evening update again only if it failed
// (usually because Gemini was busy). Does nothing when it already worked.

import { validCronRequest } from "../../../../src/auth.ts";
import { loadConfig } from "../../../../src/config.ts";
import { eveningUpdate } from "../../../../src/evening.ts";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!validCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const final = new URL(request.url).searchParams.has("late");
  return Response.json(await eveningUpdate(loadConfig(), { onlyIfMissing: true, final }));
}
