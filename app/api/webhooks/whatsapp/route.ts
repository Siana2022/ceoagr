import { NextResponse } from "next/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { parseWhatsappWebhook, validSignature } from "@/lib/modules/messaging/inbound";
import { storeWhatsapp } from "@/lib/modules/messaging/receive";

// Meta checks the endpoint once, when the webhook is registered.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (expected && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === expected) {
    return new NextResponse(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(req: Request) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !hasAdminKey()) return new NextResponse("Not configured", { status: 503 });
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"), secret)) return new NextResponse("Forbidden", { status: 403 });

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new NextResponse("Bad request", { status: 400 });
  }
  const { messages, updates } = parseWhatsappWebhook(payload, process.env.WHATSAPP_PHONE_NUMBER_ID);
  const admin = createAdminClient();
  for (const m of messages) await storeWhatsapp(admin, m);
  for (const u of updates) {
    await admin.rpc("update_message_delivery", { p_channel: "whatsapp", p_provider_id: u.id, p_status: u.status, p_error: u.error });
  }
  return NextResponse.json({ ok: true });
}
