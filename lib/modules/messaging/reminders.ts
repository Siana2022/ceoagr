import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PROVIDERS } from "./providers";
import { loadMessageContext, type ContextIds } from "./context";
import { normalizePhone, renderParams, renderText } from "./text";
import { appointmentReminderDue, reminderKey } from "./reminder-rules";
import { addDays, todayMadrid } from "@/lib/modules/format";
import type { MessageTemplate, ReminderRule } from "./types";

type Rule = ReminderRule & { org_id: string; created_at: string; message_templates: MessageTemplate | null };
type Candidate = { key: string; ids: Omit<ContextIds, "orgId">; expiresAt?: string | null };

const HOUR = 3_600_000;

async function candidates(admin: SupabaseClient, rule: Rule, now: number): Promise<Candidate[]> {
  const iso = (ms: number) => new Date(ms).toISOString();
  switch (rule.kind) {
    case "appointment_created": {
      const since = Math.max(Date.parse(rule.created_at), now - 48 * HOUR);
      const { data } = await admin.from("appointments").select("id, contact_id, case_id, starts_at")
        .eq("org_id", rule.org_id).neq("status", "cancelled").not("contact_id", "is", null)
        .gt("created_at", iso(since)).gt("starts_at", iso(now)).limit(200);
      return (data ?? []).map((a) => ({
        key: reminderKey(rule.id, a.id), ids: { contactId: a.contact_id, caseId: a.case_id, appointmentId: a.id }, expiresAt: a.starts_at,
      }));
    }
    case "appointment_before": {
      const { data } = await admin.from("appointments").select("id, contact_id, case_id, starts_at, created_at")
        .eq("org_id", rule.org_id).in("status", ["pending", "confirmed"]).not("contact_id", "is", null)
        .gt("starts_at", iso(now)).lte("starts_at", iso(now + rule.offset_hours * HOUR)).limit(200);
      return (data ?? []).filter((a) => appointmentReminderDue(a, rule.offset_hours, now)).map((a) => ({
        // The start time is part of the key: a rescheduled appointment is reminded again.
        key: reminderKey(rule.id, a.id, a.starts_at), ids: { contactId: a.contact_id, caseId: a.case_id, appointmentId: a.id }, expiresAt: a.starts_at,
      }));
    }
    case "quote_expiring": {
      const today = todayMadrid();
      const { data } = await admin.from("quotes").select("id, contact_id, valid_until")
        .eq("org_id", rule.org_id).eq("status", "sent")
        .gte("valid_until", today).lte("valid_until", addDays(today, Math.ceil(rule.offset_hours / 24))).limit(200);
      return (data ?? []).map((q) => ({ key: reminderKey(rule.id, q.id, q.valid_until), ids: { contactId: q.contact_id, quoteId: q.id } }));
    }
    case "invoice_overdue": {
      const { data } = await admin.from("invoices").select("id, contact_id, due_date")
        .eq("org_id", rule.org_id).eq("status", "issued").eq("payment_status", "pending")
        .lte("due_date", addDays(todayMadrid(), -Math.max(1, Math.ceil(rule.offset_hours / 24))))
        // Old debts are not chased retroactively when the rule is created.
        .gte("due_date", addDays(rule.created_at.slice(0, 10), -30)).limit(200);
      return (data ?? []).map((i) => ({ key: reminderKey(rule.id, i.id), ids: { contactId: i.contact_id, invoiceId: i.id } }));
    }
  }
}

// Queues the reminders that are due. The unique dedupe key makes it safe to run as often as needed.
export async function enqueueReminders(admin: SupabaseClient, now = Date.now()) {
  const { data } = await admin.from("reminder_rules").select("*, message_templates(*)").eq("active", true);
  let queued = 0;
  for (const rule of (data ?? []) as unknown as Rule[]) {
    const tpl = rule.message_templates;
    if (!tpl || !PROVIDERS[tpl.channel].status().configured) continue;
    const found = await candidates(admin, rule, now);
    if (!found.length) continue;

    const { data: existing } = await admin.from("messages").select("dedupe_key").eq("org_id", rule.org_id).in("dedupe_key", found.map((c) => c.key));
    const seen = new Set((existing ?? []).map((e) => e.dedupe_key));
    for (const c of found) {
      if (seen.has(c.key)) continue;
      const { data: contact } = await admin.from("contacts").select("email, mobile, phone, archived").eq("id", c.ids.contactId!).maybeSingle();
      if (!contact || contact.archived) continue;
      const to = tpl.channel === "email" ? contact.email : normalizePhone(contact.mobile) ?? normalizePhone(contact.phone);
      if (!to) continue;

      const ctx = await loadMessageContext(admin, { orgId: rule.org_id, ...c.ids });
      const { error } = await admin.from("messages").upsert(
        {
          org_id: rule.org_id,
          contact_id: c.ids.contactId,
          case_id: c.ids.caseId ?? null,
          appointment_id: c.ids.appointmentId ?? null,
          channel: tpl.channel,
          to_address: to,
          subject: tpl.subject ? renderText(tpl.subject, ctx).replace(/\s+/g, " ").slice(0, 300) : null,
          body: renderText(tpl.body, ctx),
          wa_template: tpl.wa_template,
          wa_language: tpl.wa_template ? tpl.wa_language : null,
          wa_params: tpl.wa_template ? renderParams(tpl.wa_params, ctx) : [],
          expires_at: c.expiresAt ?? null,
          dedupe_key: c.key,
        },
        { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
      );
      if (!error) queued++;
    }
  }
  return queued;
}
