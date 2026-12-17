"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { getCurrentRole } from "@/lib/modules/session";
import { canWrite } from "@/lib/modules/nav";
import { safeBack } from "@/lib/modules/redirect";
import { appUrl } from "@/lib/modules/app-url";
import { PROVIDERS } from "@/lib/modules/messaging/providers";
import { signatureProvider } from "@/lib/modules/signatures/provider";
import { isSignablePdf, sha256 } from "@/lib/modules/signatures/pdf";
import { generatePdfDocument } from "@/lib/modules/documents/generate";
import { hashToken, newToken, portalLink } from "./token";

export type LinkState = { link?: string; info?: string; error?: string } | undefined;

const NO_KEY = "Falta la clave SUPABASE_SERVICE_ROLE_KEY en Vercel: el portal no puede funcionar sin ella.";
const isUuid = (v: unknown): v is string => z.uuid().safeParse(v).success;

async function issueLink(contactId: string, days: number, email: boolean, intro: string): Promise<LinkState> {
  const supabase = await createClient();
  const token = newToken();
  const { error } = await supabase.from("portal_access").insert({
    contact_id: contactId, token_hash: hashToken(token), expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
  });
  if (error) return { error: "No se pudo crear el enlace. Puede que no tengas permiso sobre este contacto." };
  const link = portalLink(await appUrl(), token);
  if (!email) return { link };

  const [{ data: contact }, { data: org }] = await Promise.all([
    supabase.from("contacts").select("name, email").eq("id", contactId).maybeSingle(),
    supabase.from("organizations").select("id, name").maybeSingle(),
  ]);
  if (!contact?.email) return { link, info: "El contacto no tiene email. Copia el enlace y envíaselo tú." };
  if (!PROVIDERS.email.status().configured) return { link, info: "El email aún no está configurado. Copia el enlace y envíaselo tú." };
  const subject = `${org?.name}: ${intro}`;
  const body = (url: string) => `Hola, ${contact.name}:\n\n${intro}. Puedes acceder desde este enlace personal, válido durante ${days} días:\n\n${url}\n\nNo lo reenvíes: da acceso a tu información.\n\nUn saludo,\n${org?.name}`;
  const r = await PROVIDERS.email.send({ to: contact.email, subject, body: body(link), attachments: [] });
  if (!r.ok) return { link, info: `No se pudo enviar el email (${r.error}) Copia el enlace y envíaselo tú.` };
  // Sent directly, not through the outbox, so the link is never stored in the message history.
  await createAdminClient().from("messages").insert({
    org_id: org?.id, contact_id: contactId, channel: "email", status: "sent", sent_at: new Date().toISOString(),
    to_address: contact.email, subject, body: body("[enlace de acceso personal]"), provider_id: r.providerId,
  });
  return { link, info: `Enviado por email a ${contact.email}.` };
}

export async function createPortalLink(contactId: string, _prev: LinkState, fd: FormData): Promise<LinkState> {
  const role = await getCurrentRole();
  if (!role || !canWrite(role) || !isUuid(contactId)) return { error: "No tienes permiso" };
  if (!hasAdminKey()) return { error: NO_KEY };
  const days = z.coerce.number().int().min(1).max(365).catch(30).parse(fd.get("days"));
  const r = await issueLink(contactId, days, fd.get("email") === "on", "acceso a tu portal de cliente");
  revalidatePath(`/contacts/${contactId}`);
  return r;
}

export async function revokePortalLink(contactId: string, accessId: string) {
  const supabase = await createClient();
  if (isUuid(accessId)) await supabase.rpc("revoke_portal_access", { p_id: accessId });
  redirect(`/contacts/${contactId}?tab=portal`);
}

// RLS decides whether the user can change the record.
export async function setPortalVisible(table: "cases" | "documents", id: string, visible: boolean, fd: FormData) {
  const path = table === "cases" ? `/cases/${id}` : `/documents/${id}`;
  if ((table !== "cases" && table !== "documents") || !isUuid(id)) redirect("/");
  const supabase = await createClient();
  await supabase.from(table).update({ portal_visible: visible }).eq("id", id);
  redirect(safeBack(fd, path));
}

async function requestSignature(opts: { documentId: string; quoteId?: string; message: string; days: number; email: boolean }): Promise<LinkState> {
  if (!hasAdminKey()) return { error: NO_KEY };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Read with the user's session: they must be able to see the document.
  const { data: doc } = await supabase
    .from("documents").select("id, org_id, name, storage_path, mime_type, contact_id, archived, cases(contact_id)").eq("id", opts.documentId).maybeSingle();
  if (!doc || !user || doc.archived) return { error: "Documento no encontrado" };
  const contactId = (doc.cases as unknown as { contact_id: string } | null)?.contact_id ?? doc.contact_id;
  if (!contactId) return { error: "El documento no está asociado a ningún contacto." };
  if (doc.mime_type !== "application/pdf") return { error: "Solo se pueden enviar a firmar documentos PDF." };

  const { data: file } = await supabase.storage.from("documents").download(doc.storage_path);
  if (!file) return { error: "No se pudo leer el documento" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!(await isSignablePdf(bytes))) return { error: "Este PDF está protegido o dañado y no se puede firmar." };

  const admin = createAdminClient();
  const { data: stale } = await admin.from("signature_requests").select("id").eq("document_id", doc.id).eq("status", "pending").lt("expires_at", new Date().toISOString());
  for (const r of stale ?? []) {
    await admin.rpc("close_signature", { p_id: r.id, p_status: "cancelled", p_reason: "Caducada", p_ip: null, p_user_agent: null, p_actor: user.id });
  }
  const { data: contact } = await supabase.from("contacts").select("name, email, mobile").eq("id", contactId).maybeSingle();
  const provider = signatureProvider();
  const expiresAt = new Date(Date.now() + opts.days * 86_400_000).toISOString();
  const { data: req, error } = await admin.from("signature_requests").insert({
    org_id: doc.org_id, contact_id: contactId, document_id: doc.id, quote_id: opts.quoteId ?? null, message: opts.message || null,
    provider: provider.id, expires_at: expiresAt, document_sha256: sha256(bytes), created_by: user.id,
  }).select("id").single();
  if (error || !req) return { error: error?.code === "23505" ? "Este documento ya está pendiente de firma." : "No se pudo crear la solicitud de firma" };
  await admin.from("signature_events").insert({ org_id: doc.org_id, request_id: req.id, kind: "created", actor_id: user.id });

  const sent = await provider.create({
    requestId: req.id, documentName: doc.name, pdf: bytes, message: opts.message || null, expiresAt,
    signer: { name: contact?.name ?? "", email: contact?.email ?? null, phone: contact?.mobile ?? null },
  });
  if (!sent.ok) {
    await admin.rpc("close_signature", { p_id: req.id, p_status: "cancelled", p_reason: sent.error, p_ip: null, p_user_agent: null, p_actor: user.id });
    return { error: sent.error };
  }
  if (sent.ref) await admin.from("signature_requests").update({ provider_ref: sent.ref }).eq("id", req.id);
  const r = await issueLink(contactId, opts.days, opts.email, `tienes pendiente de firmar «${doc.name}»`);
  return r?.error ? { info: "Solicitud creada, pero no se pudo generar el enlace. Créalo desde la ficha del contacto." } : r;
}

const signatureForm = (fd: FormData) => ({
  message: String(fd.get("message") ?? "").trim().slice(0, 2000),
  days: z.coerce.number().int().min(1).max(90).catch(15).parse(fd.get("days")),
  email: fd.get("email") === "on",
});

export async function requestDocumentSignature(documentId: string, _prev: LinkState, fd: FormData): Promise<LinkState> {
  const role = await getCurrentRole();
  if (!role || !canWrite(role) || !isUuid(documentId)) return { error: "No tienes permiso" };
  const r = await requestSignature({ documentId, ...signatureForm(fd) });
  revalidatePath(`/documents/${documentId}`);
  return r;
}

// Generates the quote's PDF and sends it to be signed; signing it accepts the quote.
export async function requestQuoteSignature(quoteId: string, _prev: LinkState, fd: FormData): Promise<LinkState> {
  const role = await getCurrentRole();
  if (!role || !canWrite(role) || !isUuid(quoteId)) return { error: "No tienes permiso" };
  if (!hasAdminKey()) return { error: NO_KEY };
  const supabase = await createClient();
  const { data: pending } = await supabase.from("signature_requests").select("id").eq("quote_id", quoteId).eq("status", "pending").gt("expires_at", new Date().toISOString()).limit(1);
  if (pending?.length) return { error: "Este presupuesto ya está pendiente de firma." };
  let templateId = fd.get("template_id");
  if (!isUuid(templateId)) {
    const { data } = await supabase.from("document_templates").select("id").in("context", ["quote", "general"]).order("is_default", { ascending: false }).limit(1);
    templateId = data?.[0]?.id ?? null;
  }
  if (!isUuid(templateId)) return { error: "Crea primero una plantilla de presupuesto en Ajustes → Plantillas de documento" };
  const doc = await generatePdfDocument({ templateId, quoteId });
  if (!doc.documentId) return { error: doc.error };
  const r = await requestSignature({ documentId: doc.documentId, quoteId, ...signatureForm(fd) });
  if (!r?.error) await supabase.from("quotes").update({ status: "sent" }).eq("id", quoteId).eq("status", "draft");
  revalidatePath(`/quotes/${quoteId}`);
  return r;
}

export async function cancelSignature(requestId: string, fd: FormData) {
  const back = safeBack(fd, "/documents");
  const role = await getCurrentRole();
  if (!role || !canWrite(role) || !isUuid(requestId)) redirect(back);
  const supabase = await createClient();
  const [{ data: visible }, { data: { user } }] = await Promise.all([
    supabase.from("signature_requests").select("id").eq("id", requestId).maybeSingle(), supabase.auth.getUser(),
  ]);
  if (visible && user && hasAdminKey()) {
    await createAdminClient().rpc("close_signature", { p_id: requestId, p_status: "cancelled", p_reason: null, p_ip: null, p_user_agent: null, p_actor: user.id });
  }
  redirect(back);
}
