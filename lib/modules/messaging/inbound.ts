import { createHmac, timingSafeEqual } from "node:crypto";

// Meta signs the raw body with the app secret: "sha256=<hex>".
export function validSignature(raw: string, header: string | null, secret: string) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw, "utf8").digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export type InboundText = { id: string; from: string; text: string };
export type DeliveryUpdate = { id: string; status: string; error: string | null };

const NON_TEXT: Record<string, string> = {
  image: "[Imagen]", audio: "[Audio]", video: "[Vídeo]", document: "[Documento]", sticker: "[Sticker]", location: "[Ubicación]", contacts: "[Contacto]",
};

type WaMessage = { id?: string; from?: string; type?: string; text?: { body?: string }; button?: { text?: string } } & Record<string, { caption?: string } | unknown>;
type WaStatus = { id?: string; status?: string; errors?: { title?: string }[] };

export function parseWhatsappWebhook(payload: unknown, phoneNumberId?: string): { messages: InboundText[]; updates: DeliveryUpdate[] } {
  const messages: InboundText[] = [];
  const updates: DeliveryUpdate[] = [];
  const entries = (payload as { entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; messages?: WaMessage[]; statuses?: WaStatus[] } }[] }[] })?.entry ?? [];
  for (const change of entries.flatMap((e) => e.changes ?? [])) {
    const v = change.value;
    if (!v || (phoneNumberId && v.metadata?.phone_number_id !== phoneNumberId)) continue;
    for (const m of v.messages ?? []) {
      if (!m.id || !m.from || m.type === "reaction") continue;
      const media = m.type ? (m[m.type] as { caption?: string } | undefined) : undefined;
      const text = m.text?.body ?? m.button?.text ?? [NON_TEXT[m.type ?? ""] ?? "[Mensaje no compatible]", media?.caption].filter(Boolean).join(" ");
      messages.push({ id: m.id, from: m.from, text: text.slice(0, 10000) });
    }
    for (const s of v.statuses ?? []) {
      if (s.id && s.status) updates.push({ id: s.id, status: s.status, error: s.errors?.[0]?.title ?? null });
    }
  }
  return { messages, updates };
}
