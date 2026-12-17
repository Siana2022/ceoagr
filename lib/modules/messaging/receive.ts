import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { missingEnv } from "./providers/types";
import { normalizePhone } from "./text";
import type { InboundText } from "./inbound";

export const imapStatus = () => missingEnv(["IMAP_HOST", "IMAP_USER", "IMAP_PASSWORD"]);

// Two contacts sharing an address are ambiguous: the one updated last wins.
async function contactByEmail(admin: SupabaseClient, email: string) {
  const { data } = await admin.from("contacts").select("id, org_id")
    .ilike("email", email.replace(/[\\%_]/g, "\\$&")).eq("archived", false).order("updated_at", { ascending: false }).limit(1);
  return data?.[0] ?? null;
}

async function contactByPhone(admin: SupabaseClient, phone: string) {
  // Stored phones are free text: narrow by the last digits, then compare normalized.
  const tail = phone.slice(-9).split("").join("%");
  const { data } = await admin.from("contacts").select("id, org_id, phone, mobile")
    .or(`mobile.ilike.%${tail}%,phone.ilike.%${tail}%`).eq("archived", false).order("updated_at", { ascending: false }).limit(20);
  return (data ?? []).find((c) => normalizePhone(c.mobile) === phone || normalizePhone(c.phone) === phone) ?? null;
}

async function store(admin: SupabaseClient, row: Record<string, unknown>) {
  const { error } = await admin.from("messages").insert({ direction: "in", status: "received", ...row });
  // 23505: the provider delivered the same message twice.
  if (error && error.code !== "23505") throw new Error(`messages: ${error.message}`);
  return !error;
}

export async function storeWhatsapp(admin: SupabaseClient, m: InboundText) {
  const contact = await contactByPhone(admin, m.from);
  let orgId = contact?.org_id as string | undefined;
  if (!orgId) {
    // Unknown number: still recorded and announced, without a contact.
    const { data } = await admin.from("organizations").select("id").order("created_at").limit(1);
    orgId = data?.[0]?.id;
  }
  if (!orgId) return;
  await store(admin, { org_id: orgId, contact_id: contact?.id ?? null, channel: "whatsapp", from_address: m.from, body: m.text, provider_id: m.id });
}

// Reads new mail since the last run and files what comes from known contacts.
// Everything else is left alone: the mailbox is never modified.
export async function receiveEmail(admin: SupabaseClient, limit = 30) {
  if (!imapStatus().configured) return 0;
  const port = Number(process.env.IMAP_PORT || 993);
  const client = new ImapFlow({
    host: process.env.IMAP_HOST!,
    port,
    secure: port === 993,
    auth: { user: process.env.IMAP_USER!, pass: process.env.IMAP_PASSWORD! },
    logger: false,
    connectionTimeout: 10_000,
    socketTimeout: 30_000,
  });
  // Without a listener, a dropped connection would crash the process.
  client.on("error", () => {});
  await client.connect();
  let stored = 0;
  try {
    const box = await client.mailboxOpen("INBOX", { readOnly: true });
    const { data } = await admin.from("app_private").select("value").eq("key", "imap_state").maybeSingle();
    const state = data ? (JSON.parse(data.value) as { validity: string; uid: number }) : null;
    const validity = String(box.uidValidity);
    const save = (uid: number) => admin.from("app_private").upsert({ key: "imap_state", value: JSON.stringify({ validity, uid }) });

    // First run (or mailbox rebuilt): start from now, without importing old mail.
    if (!state || state.validity !== validity) {
      await save(box.uidNext - 1);
      return 0;
    }
    if (box.uidNext - 1 <= state.uid) return 0;

    const uids = ((await client.search({ uid: `${state.uid + 1}:*` }, { uid: true })) || [])
      .filter((u) => u > state.uid).sort((a, b) => a - b).slice(0, limit);
    for (const uid of uids) {
      const msg = await client.fetchOne(String(uid), { envelope: true, size: true }, { uid: true });
      const from = msg ? msg.envelope?.from?.[0]?.address?.toLowerCase() : undefined;
      const contact = from ? await contactByEmail(admin, from) : null;
      if (msg && from && contact) {
        let body = "[Mensaje demasiado grande: ábrelo en tu correo]";
        if ((msg.size ?? 0) <= 10 * 1024 * 1024) {
          const full = await client.fetchOne(String(uid), { source: true }, { uid: true });
          if (full && full.source) {
            const parsed = await simpleParser(full.source, { skipImageLinks: true });
            const files = parsed.attachments.map((a) => a.filename).filter(Boolean);
            body = (parsed.text ?? "").trim() + (files.length ? `\n\n[Adjuntos en el correo original: ${files.join(", ")}]` : "");
          }
        }
        const ok = await store(admin, {
          org_id: contact.org_id, contact_id: contact.id, channel: "email", from_address: from.slice(0, 320),
          to_address: process.env.IMAP_USER, subject: msg.envelope?.subject?.slice(0, 300) ?? null,
          body: body.slice(0, 50000) || "(sin texto)", provider_id: msg.envelope?.messageId ?? `uid:${validity}:${uid}`,
        });
        if (ok) stored++;
      }
      await save(uid);
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
  return stored;
}
