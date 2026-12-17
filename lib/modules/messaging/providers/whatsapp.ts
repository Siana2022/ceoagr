import "server-only";
import { missingEnv, type ChannelProvider, type OutboundMessage } from "./types";

// WhatsApp Business Cloud API (Meta).
const base = () => `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || "v23.0"}/${process.env.WHATSAPP_PHONE_NUMBER_ID}`;
const headers = () => ({ Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" });

export function whatsappPayload(msg: Pick<OutboundMessage, "to" | "body" | "template">) {
  const common = { messaging_product: "whatsapp", recipient_type: "individual", to: msg.to };
  if (msg.template) {
    return {
      ...common,
      type: "template",
      template: {
        name: msg.template.name,
        language: { code: msg.template.language },
        components: msg.template.params.length
          ? [{ type: "body", parameters: msg.template.params.map((text) => ({ type: "text", text: text || "-" })) }]
          : [],
      },
    };
  }
  return { ...common, type: "text", text: { preview_url: false, body: msg.body.slice(0, 4096) } };
}

type GraphError = { error?: { code?: number; message?: string } };

export const whatsappProvider: ChannelProvider = {
  channel: "whatsapp",
  status: () => missingEnv(["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"]),
  async verify() {
    try {
      const res = await fetch(`${base()}?fields=id`, { headers: headers(), signal: AbortSignal.timeout(10_000) });
      if (res.ok) return { ok: true };
      const body = (await res.json().catch(() => ({}))) as GraphError;
      return { ok: false, error: `WhatsApp rechazó las claves: ${body.error?.message ?? `código ${res.status}`}` };
    } catch {
      return { ok: false, error: "No se pudo conectar con WhatsApp." };
    }
  },
  async send(msg) {
    try {
      const res = await fetch(`${base()}/messages`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(whatsappPayload(msg)),
        signal: AbortSignal.timeout(20_000),
      });
      const body = (await res.json().catch(() => ({}))) as GraphError & { messages?: { id: string }[] };
      if (res.ok) return { ok: true, providerId: body.messages?.[0]?.id ?? null };
      return {
        ok: false,
        error: `WhatsApp: ${body.error?.message ?? `código ${res.status}`}`,
        retry: res.status === 429 || res.status >= 500,
      };
    } catch (e) {
      // After a timeout the message may have gone out: do not risk sending it twice.
      const timedOut = (e as Error).name === "TimeoutError";
      return { ok: false, error: timedOut ? "WhatsApp no respondió a tiempo; puede que el mensaje haya salido." : "No se pudo conectar con WhatsApp.", retry: !timedOut };
    }
  },
};
