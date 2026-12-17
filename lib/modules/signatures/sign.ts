import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeFileName } from "@/lib/modules/documents/storage";
import type { PortalSession } from "@/lib/modules/portal/session";
import { buildSignedPdf, sha256 } from "./pdf";
import { CONSENT_TEXT, type SignForm } from "./schema";

export async function completeInternalSignature(
  s: PortalSession,
  requestId: string,
  form: SignForm,
  client: { ip: string; userAgent: string },
): Promise<{ error?: string }> {
  const admin = createAdminClient();
  const { data: req } = await admin
    .from("signature_requests")
    .select("id, status, expires_at, document_sha256, document_id")
    .eq("id", requestId).eq("contact_id", s.contact.id).eq("org_id", s.orgId).eq("provider", "internal")
    .maybeSingle();
  if (!req || req.status !== "pending") return { error: "Esta solicitud de firma ya no está pendiente." };
  if (Date.parse(req.expires_at) <= Date.now()) return { error: "El plazo para firmar ha terminado. Pide que te la envíen de nuevo." };

  const { data: doc } = await admin.from("documents").select("name, storage_path").eq("id", req.document_id).eq("org_id", s.orgId).maybeSingle();
  const { data: file } = doc ? await admin.storage.from("documents").download(doc.storage_path) : { data: null };
  if (!doc || !file) return { error: "No se pudo leer el documento. Avísanos, por favor." };
  const original = new Uint8Array(await file.arrayBuffer());
  if (sha256(original) !== req.document_sha256) return { error: "El documento ha cambiado desde que se envió a firmar. Avísanos, por favor." };

  const signedAt = new Date();
  let signed: Uint8Array;
  try {
    signed = await buildSignedPdf(
      original,
      {
        requestId, documentName: doc.name, documentSha256: req.document_sha256, signerName: form.name, signerTaxId: form.tax_id,
        signedAt, ip: client.ip, userAgent: client.userAgent, consent: CONSENT_TEXT, signaturePng: form.signature,
      },
      { name: s.org.name, color: s.org.color, logo_data: s.org.logo },
    );
  } catch {
    return { error: "No se pudo generar el documento firmado. Inténtalo de nuevo." };
  }

  const name = `${doc.name.replace(/\.pdf$/i, "")} (firmado).pdf`;
  const path = `org/${s.orgId}/signatures/${requestId}/${randomUUID()}-${safeFileName(name).base}.pdf`;
  const { error: upError } = await admin.storage.from("documents").upload(path, Buffer.from(signed), { contentType: "application/pdf" });
  if (upError) return { error: "No se pudo guardar el documento firmado. Inténtalo de nuevo." };

  const { data: documentId, error } = await admin.rpc("complete_signature", {
    p_id: requestId, p_name: form.name, p_tax_id: form.tax_id, p_ip: client.ip, p_user_agent: client.userAgent, p_consent: CONSENT_TEXT,
    p_access: s.accessId, p_signed_at: signedAt.toISOString(), p_path: path, p_file_name: name, p_size: signed.length, p_sha256: sha256(signed),
  });
  if (error || !documentId) {
    await admin.storage.from("documents").remove([path]);
    return { error: "Esta solicitud de firma ya no está pendiente." };
  }
  return {};
}

// First time the client opens the document to sign it.
export async function recordView(s: PortalSession, requestId: string, client: { ip: string; userAgent: string }) {
  const admin = createAdminClient();
  const { count } = await admin.from("signature_events").select("id", { count: "exact", head: true }).eq("request_id", requestId).eq("kind", "viewed");
  if (!count) await admin.from("signature_events").insert({ org_id: s.orgId, request_id: requestId, kind: "viewed", ip: client.ip, user_agent: client.userAgent });
}
