import "server-only";
import { createClient } from "@/lib/supabase/server";
import { hasAdminKey } from "@/lib/supabase/admin";
import { PROVIDERS } from "./providers";
import { imapStatus } from "./receive";
import type { Message, MessageTemplate, ReminderRule, SendChannel } from "./types";

export type ChannelState = { ready: boolean; missing: string[] };

// What still has to be configured on the server for each channel (names only, never values).
export function channelStates(): Record<SendChannel | "inbox", ChannelState> {
  const key = hasAdminKey() ? [] : ["SUPABASE_SERVICE_ROLE_KEY"];
  const build = (missing: string[]) => ({ ready: !key.length && !missing.length, missing: [...key, ...missing] });
  return {
    email: build(PROVIDERS.email.status().missing),
    whatsapp: build(PROVIDERS.whatsapp.status().missing),
    inbox: build(imapStatus().missing),
  };
}

export async function listMessages(f: { contactId?: string; caseId?: string; limit?: number }) {
  const supabase = await createClient();
  let q = supabase.from("messages").select("*").order("created_at", { ascending: false }).limit(f.limit ?? 50);
  if (f.contactId) q = q.eq("contact_id", f.contactId);
  if (f.caseId) q = q.eq("case_id", f.caseId);
  const { data } = await q;
  const rows = (data ?? []) as Message[];
  const ids = [...new Set(rows.map((m) => m.created_by).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profiles } = await supabase.from("profiles").select("user_id, full_name").in("user_id", ids);
    for (const p of profiles ?? []) names.set(p.user_id, p.full_name);
  }
  return { rows, names };
}

export async function listMessageTemplates(): Promise<MessageTemplate[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("message_templates").select("*").order("name");
  return (data ?? []) as MessageTemplate[];
}

export async function getMessageTemplate(id: string): Promise<MessageTemplate | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("message_templates").select("*").eq("id", id).maybeSingle();
  return data as MessageTemplate | null;
}

export async function listReminderRules(): Promise<ReminderRule[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("reminder_rules").select("id, kind, offset_hours, template_id, active").order("created_at");
  return (data ?? []) as ReminderRule[];
}
