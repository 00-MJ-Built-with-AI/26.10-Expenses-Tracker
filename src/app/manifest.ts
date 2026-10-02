import type { MetadataRoute } from "next";

/**
 * Makes the app installable to the home screen. `display: standalone` drops the
 * browser chrome so it behaves like a native app once added.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Masareef — Expenses",
    short_name: "Masareef",
    description: "Track expenses, recurring bills and installments.",
    start_url: "/",
    display: "standalone",
    background_color: "#0f1117",
    theme_color: "#0f1117",
    orientation: "portrait",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
