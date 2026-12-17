import { Raw, escapeHtml, type TemplateContext } from "@/lib/modules/documents/render";

function lookup(ctx: TemplateContext, path: string): unknown {
  let cur: unknown = ctx;
  for (const part of path.split(".")) {
    if (cur && typeof cur === "object" && !(cur instanceof Raw) && Object.prototype.hasOwnProperty.call(cur, part)) {
      cur = (cur as Record<string, unknown>)[part];
    } else return undefined;
  }
  return cur instanceof Raw ? "" : cur;
}

// Plain-text counterpart of renderTemplate(): nothing is HTML-escaped.
export function renderText(body: string, ctx: TemplateContext): string {
  return body.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_m, path: string) => {
    const v = lookup(ctx, path);
    return v === undefined || v === null ? "" : String(v);
  });
}

export const renderParams = (keys: string[], ctx: TemplateContext) => keys.map((k) => renderText(`{{${k}}}`, ctx));

// Everything is escaped; only bare http(s) links become clickable.
export function textToHtml(text: string): string {
  const html = escapeHtml(text)
    .replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`)
    .replace(/\r?\n/g, "<br>");
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1e293b">${html}</div>`;
}

// International digits without "+", as WhatsApp expects. Spanish numbers may omit the prefix.
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const hasPrefix = /^\s*(\+|00)/.test(raw);
  let d = raw.replace(/\D/g, "");
  if (hasPrefix) d = d.replace(/^00/, "");
  else if (/^[6-9]\d{8}$/.test(d)) d = `34${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}
