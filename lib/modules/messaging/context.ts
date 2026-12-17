import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildContext, type OrgBranding } from "@/lib/modules/documents/context";
import type { TemplateContext } from "@/lib/modules/documents/render";
import { fmtDate, fmtTime } from "@/lib/modules/format";
import { formatMoney } from "@/lib/modules/time/calc";

export type ContextIds = {
  orgId: string;
  contactId?: string | null;
  caseId?: string | null;
  appointmentId?: string | null;
  quoteId?: string | null;
  invoiceId?: string | null;
};

const day = (d: string | null) => (d ? fmtDate(`${d}T12:00:00Z`) : "");

// Loads the data a message template can mention. Works with the user's client
// (RLS applies) or with the service client, hence the explicit org filters.
export async function loadMessageContext(supabase: SupabaseClient, ids: ContextIds): Promise<TemplateContext> {
  const one = async (table: string, columns: string, id: string | null | undefined) => {
    if (!id) return null;
    const { data } = await supabase.from(table).select(columns).eq("id", id).eq("org_id", ids.orgId).maybeSingle();
    return data as unknown as Record<string, unknown> | null;
  };
  const [{ data: org }, contact, kase, appt, quote, invoice] = await Promise.all([
    supabase.from("organizations").select("name, settings").eq("id", ids.orgId).maybeSingle(),
    one("contacts", "name, legal_name, tax_id, email, phone, mobile, address", ids.contactId),
    one("cases", "code, title, status, priority, due_at, case_types(pipeline)", ids.caseId),
    one("appointments", "title, starts_at, resources(name)", ids.appointmentId),
    one("quotes", "number, title, total, valid_until", ids.quoteId),
    one("invoices", "number, total, paid_amount, due_date", ids.invoiceId),
  ]);
  const pipeline = (kase?.case_types as { pipeline?: { key: string; label: string }[] } | null)?.pipeline ?? [];

  const ctx = buildContext({
    org: { name: (org?.name as string) ?? "", branding: (org?.settings?.branding ?? {}) as OrgBranding },
    contact: contact as Parameters<typeof buildContext>[0]["contact"],
    kase: kase
      ? {
          code: String(kase.code), title: String(kase.title), status: String(kase.status), priority: String(kase.priority),
          statusLabel: pipeline.find((s) => s.key === kase.status)?.label, due_at: kase.due_at as string | null,
        }
      : null,
    today: fmtDate(new Date().toISOString()),
  });
  return {
    ...ctx,
    appointment: appt
      ? {
          title: appt.title,
          date: fmtDate(String(appt.starts_at)),
          time: fmtTime(String(appt.starts_at)),
          resource: (appt.resources as { name: string } | null)?.name ?? "",
        }
      : {},
    quote: quote
      ? { number: quote.number, title: quote.title, total: formatMoney(Number(quote.total)), valid_until: day(quote.valid_until as string | null) }
      : {},
    invoice: invoice
      ? {
          number: invoice.number,
          total: formatMoney(Number(invoice.total)),
          pending: formatMoney(Number(invoice.total) - Number(invoice.paid_amount)),
          due_date: day(invoice.due_date as string | null),
        }
      : {},
  };
}
