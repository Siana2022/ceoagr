import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Message, SendChannel } from "./types";
import { PROVIDERS } from "./providers";
import type { OutboundMessage, SendResult } from "./providers/types";

const MAX_ATTACHMENTS_BYTES = 15 * 1024 * 1024;

async function loadAttachments(admin: SupabaseClient, m: Message): Promise<{ files?: OutboundMessage["attachments"]; error?: string }> {
  if (!m.document_ids.length) return { files: [] };
  const { data: docs } = await admin
    .from("documents")
    .select("id, name, storage_path, mime_type, size_bytes")
    .in("id", m.document_ids)
    .eq("org_id", m.org_id);
  if ((docs ?? []).length !== m.document_ids.length) return { error: "Uno de los adjuntos ya no existe." };
  if ((docs ?? []).reduce((s, d) => s + Number(d.size_bytes ?? 0), 0) > MAX_ATTACHMENTS_BYTES) {
    return { error: "Los adjuntos superan los 15 MB. Compártelos por el portal de clientes." };
  }
  const files: OutboundMessage["attachments"] = [];
  for (const d of docs ?? []) {
    const { data } = await admin.storage.from("documents").download(d.storage_path);
    if (!data) return { error: `No se pudo leer el adjunto ${d.name}.` };
    files.push({ filename: d.name, content: Buffer.from(await data.arrayBuffer()), contentType: d.mime_type ?? "application/octet-stream" });
  }
  return { files };
}

async function deliver(admin: SupabaseClient, m: Message): Promise<SendResult> {
  const provider = PROVIDERS[m.channel as SendChannel];
  if (!provider.status().configured) return { ok: false, error: "El canal no está configurado.", retry: true };
  if (!m.to_address) return { ok: false, error: "Falta el destinatario.", retry: false };
  const att = await loadAttachments(admin, m);
  if (att.error) return { ok: false, error: att.error, retry: false };
  return provider.send({
    to: m.to_address,
    subject: m.subject,
    body: m.body,
    attachments: att.files ?? [],
    template: m.wa_template ? { name: m.wa_template, language: m.wa_language ?? "es", params: m.wa_params } : null,
  });
}

// Sends one message (`id`) or everything that is due. `admin` is the service client.
export async function processOutbox(admin: SupabaseClient, opts: { id?: string; budgetMs?: number } = {}) {
  const deadline = Date.now() + (opts.budgetMs ?? 40_000);
  const totals = { sent: 0, failed: 0 };
  // One at a time, so a message is never claimed without time left to send it.
  for (;;) {
    const { data, error } = await admin.rpc("claim_messages", { p_limit: 1, p_id: opts.id ?? null });
    if (error) throw new Error(`claim_messages: ${error.message}`);
    const m = (data as Message[] | null)?.[0];
    if (!m) return totals;
    let r: SendResult;
    try {
      r = await deliver(admin, m);
    } catch {
      r = { ok: false, error: "Error inesperado al enviar.", retry: false };
    }
    await admin.rpc("finish_message", {
      p_id: m.id,
      p_ok: r.ok,
      p_provider_id: r.ok ? r.providerId : null,
      p_error: r.ok ? null : r.error,
      p_retry: r.ok ? false : r.retry,
    });
    totals[r.ok ? "sent" : "failed"]++;
    if (opts.id || Date.now() > deadline) return totals;
  }
}
