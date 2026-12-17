export function parseModelsResponse(data: unknown): string[] {
  const list = typeof data === "object" && data !== null && Array.isArray((data as { models?: unknown }).models)
    ? (data as { models: unknown[] }).models
    : [];
  return list
    .map((m) => (typeof m === "object" && m !== null ? (m as { name?: unknown }).name : undefined))
    .filter((n): n is string => typeof n === "string");
}

export function parseGenerateResponse(data: unknown): string | null {
  const text = typeof data === "object" && data !== null && typeof (data as { response?: unknown }).response === "string"
    ? ((data as { response: string }).response).trim()
    : "";
  return text || null;
}
