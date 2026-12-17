import type { Instrumentation } from "next";

// Server errors go to the platform log and, if ERROR_WEBHOOK_URL is set, to that
// address (Slack, Teams, Sentry relay...). Only technical data: no query string,
// headers, user or form contents.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const e = error as { message?: string; digest?: string };
  const entry = {
    event: "server_error",
    message: String(e?.message ?? error).slice(0, 500),
    digest: e?.digest,
    method: request.method,
    route: context.routePath,
    type: context.routeType,
  };
  console.error(JSON.stringify(entry));
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `Error en ceoagr: ${entry.method} ${entry.route} (${entry.digest ?? "sin código"})` }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Reporting must never break the request.
  }
};
