"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentRole } from "@/lib/modules/session";
import { isAdminRole, isStaffRole } from "@/lib/modules/nav";
import { storeFile } from "@/lib/modules/documents/storage";
import { loadOrg } from "@/lib/modules/documents/generate";
import { renderPdf } from "@/lib/modules/pdf/engine";
import { formatMoney } from "@/lib/modules/time/calc";
import { channelStates } from "@/lib/modules/messaging/queries";
import { processOutbox } from "@/lib/modules/messaging/dispatch";
import { invoiceHtml } from "./html";
import { getInvoice, getInvoiceSettings } from "./queries";
import { invoiceLineSchema, invoiceMetaSchema, invoiceSettingsSchema, linesFromQuote, parseDecimal, paymentSchema } from "./schema";
import { issueError, TAX_RATES } from "./types";

const isUuid = (v: unknown): v is string => z.uuid().safeParse(v).success;
const orNull = (v: unknown) => (isUuid(v) ? v : null);
const url = (id: string, error?: string, ok = "saved") => `/invoices/${id}?${error ? `error=${encodeURIComponent(error)}` : `${ok}=1`}`;

async function staff(id?: string) {
  const role = await getCurrentRole();
  if (!role || !isStaffRole(role) || (id !== undefined && !isUuid(id))) redirect("/");
  return role;
}

export async function createInvoice(fd: FormData) {
  await staff();
  const contactId = fd.get("contact_id");
  if (!isUuid(contactId)) redirect(`/invoices?error=${encodeURIComponent("Elige un cliente")}`);
  const [supabase, settings] = [await createClient(), await getInvoiceSettings()];
  const { data, error } = await supabase.from("invoices")
    .insert({ contact_id: contactId, case_id: orNull(fd.get("case_id")), irpf_rate: settings.irpf_rate }).select("id").single();
  redirect(error || !data ? `/invoices?error=${encodeURIComponent("No se pudo crear la factura")}` : `/invoices/${data.id}`);
}

export async function createInvoiceFromQuote(quoteId: string, fd: FormData) {
  await staff(quoteId);
  const back = (msg: string): never => redirect(`/quotes/${quoteId}?error=${encodeURIComponent(msg)}`);
  const percent = parseDecimal(fd.get("percent"));
  if (!(percent > 0 && percent <= 100)) back("El porcentaje debe estar entre 1 y 100");
  const [supabase, settings] = [await createClient(), await getInvoiceSettings()];
  const [{ data: q }, { data: lines }] = await Promise.all([
    supabase.from("quotes").select("number, title, tax_rate, subtotal, contact_id, opportunities(case_id)").eq("id", quoteId).maybeSingle(),
    supabase.from("quote_lines").select("description, quantity, unit_price").eq("quote_id", quoteId).order("position").order("created_at"),
  ]);
  if (!q || !lines?.length) return back("El presupuesto no tiene líneas");
  const rate = Number(q.tax_rate);
  if (!(TAX_RATES as readonly number[]).includes(rate)) back("El IVA del presupuesto debe ser 21, 10, 4 o 0 para poder facturarlo");

  const { data: inv } = await supabase.from("invoices").insert({
    contact_id: q.contact_id, quote_id: quoteId, irpf_rate: settings.irpf_rate,
    case_id: (q.opportunities as unknown as { case_id: string | null } | null)?.case_id ?? null,
  }).select("id").single();
  if (!inv) return back("No se pudo crear la factura");
  const { error } = await supabase.from("invoice_lines").insert(
    linesFromQuote({
      number: q.number, title: q.title, tax_rate: rate, subtotal: Number(q.subtotal),
      lines: lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), unit_price: Number(l.unit_price) })),
    }, percent).map((l) => ({ ...l, invoice_id: inv.id })),
  );
  redirect(url(inv.id, error ? "No se pudieron copiar las líneas" : undefined));
}

export async function updateInvoice(id: string, fd: FormData) {
  await staff(id);
  const p = invoiceMetaSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) redirect(url(id, p.error.issues[0].message));
  const supabase = await createClient();
  const reason = fd.get("rectify_reason");
  const { data } = await supabase.from("invoices")
    .update({ ...p.data, ...(typeof reason === "string" ? { rectify_reason: reason.trim().slice(0, 500) } : {}) }).eq("id", id).select("id");
  redirect(url(id, data?.length ? undefined : "No se pudo guardar"));
}

export async function saveInvoiceLine(id: string, lineId: string | null, fd: FormData) {
  await staff(id);
  const p = invoiceLineSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) redirect(url(id, p.error.issues[0].message));
  const supabase = await createClient();
  const { error } = lineId && isUuid(lineId)
    ? await supabase.from("invoice_lines").update(p.data).eq("id", lineId).eq("invoice_id", id)
    : await supabase.from("invoice_lines").insert({ ...p.data, invoice_id: id, position: Number(fd.get("position")) || 0 });
  redirect(error ? url(id, "No se pudo guardar la línea") : `/invoices/${id}`);
}

export async function deleteInvoiceLine(id: string, lineId: string) {
  await staff(id);
  const supabase = await createClient();
  if (isUuid(lineId)) await supabase.from("invoice_lines").delete().eq("id", lineId).eq("invoice_id", id);
  redirect(`/invoices/${id}`);
}

export async function deleteDraftInvoice(id: string) {
  await staff(id);
  const supabase = await createClient();
  const { data } = await supabase.from("invoices").delete().eq("id", id).eq("status", "draft").select("id");
  redirect(data?.length ? "/invoices" : url(id, "Solo se pueden borrar borradores"));
}

// The PDF is generated once and kept: it is the document the client receives.
async function ensurePdf(id: string): Promise<{ documentId?: string; error?: string }> {
  const found = await getInvoice(id);
  if (!found || found.invoice.status !== "issued") return { error: "Factura no emitida" };
  const { invoice, lines, original } = found;
  if (invoice.document_id) return { documentId: invoice.document_id };
  const supabase = await createClient();
  try {
    const org = await loadOrg(supabase);
    const title = `Factura ${invoice.number}`;
    const pdf = await renderPdf(invoiceHtml(invoice, lines, original), {}, org.pdf, title);
    const stored = await storeFile({
      file: new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), fileName: `${title}.pdf`, contentType: "application/pdf",
      target: { caseId: null, contactId: invoice.contact_id }, tags: ["factura"],
    });
    if (!stored.id) return { error: stored.error };
    const { data } = await supabase.from("invoices").update({ document_id: stored.id }).eq("id", id).is("document_id", null).select("id");
    return data?.length ? { documentId: stored.id } : { error: "No se pudo guardar el PDF" };
  } catch {
    return { error: "No se pudo generar el PDF" };
  }
}

export async function issueInvoice(id: string) {
  const role = await staff(id);
  if (!isAdminRole(role)) redirect(url(id, issueError("forbidden")));
  const supabase = await createClient();
  const { error } = await supabase.rpc("issue_invoice", { p_id: id });
  if (error) redirect(url(id, issueError(error.message)));
  const pdf = await ensurePdf(id);
  redirect(url(id, pdf.error ? `Factura emitida, pero falta el PDF: ${pdf.error}. Pulsa «Generar PDF».` : undefined, "issued"));
}

export async function createInvoicePdf(id: string) {
  await staff(id);
  const r = await ensurePdf(id);
  redirect(r.documentId ? `/documents/${r.documentId}` : url(id, r.error));
}

// Shares the PDF in the client's portal and, if email is set up, sends it.
export async function sendInvoice(id: string) {
  await staff(id);
  const pdf = await ensurePdf(id);
  const found = await getInvoice(id);
  if (!pdf.documentId || !found) return redirect(url(id, pdf.error ?? "Factura no encontrada"));
  const supabase = await createClient();
  await supabase.from("documents").update({ portal_visible: true }).eq("id", pdf.documentId);
  const { invoice, contact } = found;
  if (!contact?.email) redirect(url(id, "Compartida en el portal, pero el cliente no tiene email."));
  if (!channelStates().email.ready) redirect(url(id, "Compartida en el portal, pero el email aún no está configurado y no se ha enviado."));
  const { data: msg } = await supabase.from("messages").insert({
    channel: "email", status: "queued", contact_id: contact.id, to_address: contact.email, document_ids: [pdf.documentId],
    subject: `Factura ${invoice.number} de ${invoice.issuer?.name}`,
    body: `Hola, ${contact.name}:\n\nTe adjuntamos la factura ${invoice.number} por importe de ${formatMoney(invoice.total)}.\n\nUn saludo,\n${invoice.issuer?.name}`,
  }).select("id").single();
  if (!msg) return redirect(url(id, "Compartida en el portal, pero no se pudo preparar el email."));
  const admin = createAdminClient();
  await processOutbox(admin, { id: msg.id });
  const { data: sent } = await admin.from("messages").select("status").eq("id", msg.id).maybeSingle();
  redirect(url(id, sent?.status === "sent" ? undefined : "El email no ha salido todavía. Mira su estado en Comunicaciones del contacto.", "sent"));
}

export async function addPayment(id: string, fd: FormData) {
  await staff(id);
  const p = paymentSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) redirect(url(id, p.error.issues[0].message));
  const supabase = await createClient();
  const { error } = await supabase.from("invoice_payments").insert({ ...p.data, invoice_id: id });
  redirect(url(id, error ? "No se pudo registrar el cobro" : undefined));
}

export async function deletePayment(id: string, paymentId: string) {
  await staff(id);
  const supabase = await createClient();
  const { data } = isUuid(paymentId) ? await supabase.from("invoice_payments").delete().eq("id", paymentId).eq("invoice_id", id).select("id") : { data: null };
  redirect(url(id, data?.length ? undefined : "Solo un administrador puede quitar cobros"));
}

export async function rectifyInvoice(id: string, fd: FormData) {
  await staff(id);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_rectifying_invoice", {
    p_id: id, p_type: String(fd.get("type") ?? ""), p_reason: String(fd.get("reason") ?? "").slice(0, 500),
  });
  redirect(error || !data ? url(id, issueError(error?.message)) : `/invoices/${data}`);
}

export async function saveInvoiceSettings(fd: FormData) {
  const role = await staff();
  if (!isAdminRole(role)) redirect("/");
  const p = invoiceSettingsSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) redirect(`/settings/invoicing?error=${encodeURIComponent(p.error.issues[0].message)}`);
  const supabase = await createClient();
  const { data: orgId } = await supabase.rpc("current_org_id");
  const { error } = await supabase.from("invoice_settings").upsert({ org_id: orgId, ...p.data });
  redirect(error ? "/settings/invoicing?error=No se pudo guardar" : "/settings/invoicing?saved=1");
}
