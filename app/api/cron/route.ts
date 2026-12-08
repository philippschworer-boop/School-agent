// Vercel Cron calls this on school evenings (see vercel.json) with
// "Authorization: Bearer $CRON_SECRET".

import { validCronRequest } from "../../../src/auth.ts";
import { loadConfig } from "../../../src/config.ts";
import { eveningUpdate } from "../../../src/evening.ts";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!validCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  return Response.json(await eveningUpdate(loadConfig()));
}
