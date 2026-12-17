import "server-only";
import { headers } from "next/headers";

// Public address of the app, for links sent to clients. Taken from the
// deployment, not from the request, so a forged Host header cannot change it.
export async function appUrl() {
  const fixed = process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (fixed) return (fixed.startsWith("http") ? fixed : `https://${fixed}`).replace(/\/$/, "");
  return `http://${(await headers()).get("host") ?? "localhost:3000"}`;
}
