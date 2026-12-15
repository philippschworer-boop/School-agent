// The web app manifest, per family: the home-screen app starts from the
// family's own link, so it is signed in even without Safari's cookies.

import { appPassword, readSession } from "../../../src/auth.ts";

export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  const k = new URL(request.url).searchParams.get("k") ?? "";
  const start = k && readSession(k, appPassword()) ? `/?k=${encodeURIComponent(k)}` : "/";
  const manifest = {
    name: "LFPH Digest",
    short_name: "LFPH Digest",
    description: "Tomorrow's school plan and what to pack",
    id: "/",
    start_url: start,
    scope: "/",
    display: "standalone",
    background_color: "#f4f1ea",
    theme_color: "#2f5d50",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "private, no-store" },
  });
}
