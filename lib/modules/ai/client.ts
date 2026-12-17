import "server-only";
import { parseGenerateResponse, parseModelsResponse } from "./parse";

export type AiResult<T> = { ok: true; value: T } | { ok: false; error: string };

function baseUrl(endpoint: string) {
  return endpoint.replace(/\/+$/, "");
}

function connectionError(e: unknown): string {
  if (e instanceof Error && e.name === "TimeoutError") return "Tiempo de espera agotado. Comprueba que el servidor esté encendido y en la misma red.";
  return "No se pudo conectar con el servidor de IA.";
}

export async function listOllamaModels(endpoint: string, timeoutMs = 5000): Promise<AiResult<string[]>> {
  try {
    const res = await fetch(`${baseUrl(endpoint)}/api/tags`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { ok: false, error: `El servidor respondió con el código ${res.status}.` };
    return { ok: true, value: parseModelsResponse(await res.json()) };
  } catch (e) {
    return { ok: false, error: connectionError(e) };
  }
}

export async function generateCompletion(
  endpoint: string,
  model: string,
  prompt: string,
  timeoutMs = 90_000,
): Promise<AiResult<string>> {
  try {
    const res = await fetch(`${baseUrl(endpoint)}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, stream: false }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, error: `El servidor respondió con el código ${res.status}.` };
    const text = parseGenerateResponse(await res.json());
    if (!text) return { ok: false, error: "El modelo no devolvió ningún texto." };
    return { ok: true, value: text };
  } catch (e) {
    return { ok: false, error: connectionError(e) };
  }
}
