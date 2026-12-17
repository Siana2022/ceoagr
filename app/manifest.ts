import type { MetadataRoute } from "next";

// Lets people install the app on a phone or desktop.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AGR · Gestión",
    short_name: "AGR",
    lang: "es",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#003366",
    icons: [192, 512].map((s) => ({ src: `/icon-${s}.png`, sizes: `${s}x${s}`, type: "image/png" })),
    shortcuts: [
      { name: "Fichar", url: "/clock" },
      { name: "Mis horas", url: "/time" },
      { name: "Gastos", url: "/expenses" },
    ],
  };
}
