import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "School",
    short_name: "School",
    description: "Tomorrow's school plan and what to pack",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f1ea",
    theme_color: "#2f5d50",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
