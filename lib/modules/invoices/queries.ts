import "server-only";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_SETTINGS, type Invoice, type InvoiceLine, type InvoicePayment, type InvoiceSettings } from "./types";

const AMOUNTS = ["irpf_rate", "subtotal", "tax_total", "irpf_total", "total", "paid_amount"] as const;
const toInvoice = (r: Record<string, unknown>) =>
  ({ ...r, ...Object.fromEntries(AMOUNTS.filter((k) => k in r).map((k) => [k, Number(r[k])])) }) as unknown as Invoice;

export type InvoiceRow = Pick<Invoice, "id" | "number" | "status" | "kind" | "issue_date" | "due_date" | "subtotal" | "tax_total" | "irpf_total" | "total" | "paid_amount" | "payment_status" | "customer"> & { contact_name: string };

export async function listInvoices(f: { year?: number; contactId?: string; caseId?: string; quoteId?: string; issuedOnly?: boolean; limit?: number } = {}): Promise<InvoiceRow[]> {
  const supabase = await createClient();
  let q = supabase.from("invoices")
    .select("id, number, status, kind, issue_date, due_date, subtotal, tax_total, irpf_total, total, paid_amount, payment_status, customer, contacts(name)")
    .order("issue_date", { ascending: false, nullsFirst: true }).order("record_seq", { ascending: false, nullsFirst: true }).limit(f.limit ?? 500);
  if (f.contactId) q = q.eq("contact_id", f.contactId);
  if (f.caseId) q = q.eq("case_id", f.caseId);
  if (f.quoteId) q = q.eq("quote_id", f.quoteId);
  if (f.issuedOnly) q = q.eq("status", "issued");
  // Drafts have no date yet: they show in every year.
  if (f.year) q = q.or(`issue_date.is.null,and(issue_date.gte.${f.year}-01-01,issue_date.lte.${f.year}-12-31)`);
  const { data } = await q;
  return (data ?? []).map(({ contacts, ...r }) => ({ ...toInvoice(r), contact_name: (contacts as unknown as { name: string } | null)?.name ?? "—" }));
}

export async function getInvoice(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("invoices").select("*, contacts(id, name, email), cases(id, code, title)").eq("id", id).maybeSingle();
  if (!data) return null;
  const { contacts, cases, ...row } = data;
  const [lines, payments, original, rectifications] = await Promise.all([
    supabase.from("invoice_lines").select("id, description, quantity, unit_price, tax_rate, amount").eq("invoice_id", id).order("position").order("created_at"),
    supabase.from("invoice_payments").select("id, paid_on, amount, method, note").eq("invoice_id", id).order("paid_on"),
    row.rectifies_id ? supabase.from("invoices").select("id, number, issue_date").eq("id", row.rectifies_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("invoices").select("id, number, status, total").eq("rectifies_id", id).order("created_at"),
  ]);
  return {
    invoice: toInvoice(row),
    contact: contacts as { id: string; name: string; email: string | null } | null,
    kase: cases as { id: string; code: string; title: string } | null,
    lines: (lines.data ?? []).map((l) => ({ ...l, quantity: Number(l.quantity), unit_price: Number(l.unit_price), tax_rate: Number(l.tax_rate), amount: Number(l.amount) })) as InvoiceLine[],
    payments: (payments.data ?? []).map((p) => ({ ...p, amount: Number(p.amount) })) as InvoicePayment[],
    original: original.data as { id: string; number: string; issue_date: string } | null,
    rectifications: (rectifications.data ?? []).map((r) => ({ ...r, total: Number(r.total) })) as { id: string; number: string | null; status: string; total: number }[],
  };
}

export async function getInvoiceSettings(): Promise<InvoiceSettings> {
  const supabase = await createClient();
  const { data } = await supabase.from("invoice_settings").select("series, rectifying_series, due_days, irpf_rate, iban, footer").maybeSingle();
  return data ? ({ ...data, irpf_rate: Number(data.irpf_rate) } as InvoiceSettings) : DEFAULT_SETTINGS;
}
