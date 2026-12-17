import "server-only";
import { createClient } from "@/lib/supabase/server";

export type SignatureStatus = "pending" | "signed" | "declined" | "cancelled";
export const SIGNATURE_LABELS: Record<SignatureStatus | "expired", string> = {
  pending: "Pendiente de firma", signed: "Firmado", declined: "Rechazado por el cliente", cancelled: "Cancelado", expired: "Plazo agotado",
};

export type SignatureRow = {
  id: string; document_id: string; status: SignatureStatus; state: SignatureStatus | "expired"; expires_at: string; created_at: string;
  signer_name: string | null; signer_tax_id: string | null; signed_at: string | null; signed_document_id: string | null; decline_reason: string | null;
  document_name: string;
};

export async function listSignatures(f: { contactId?: string; documentId?: string; quoteId?: string }): Promise<SignatureRow[]> {
  const supabase = await createClient();
  let q = supabase.from("signature_requests")
    .select("id, document_id, status, expires_at, created_at, signer_name, signer_tax_id, signed_at, signed_document_id, decline_reason, documents!signature_requests_document_id_fkey(name)")
    .order("created_at", { ascending: false }).limit(50);
  if (f.contactId) q = q.eq("contact_id", f.contactId);
  if (f.documentId) q = q.or(`document_id.eq.${f.documentId},signed_document_id.eq.${f.documentId}`);
  if (f.quoteId) q = q.eq("quote_id", f.quoteId);
  const { data } = await q;
  const now = Date.now();
  return (data ?? []).map(({ documents, ...r }) => ({
    ...r,
    document_name: (documents as unknown as { name: string } | null)?.name ?? "Documento",
    state: r.status === "pending" && Date.parse(r.expires_at) <= now ? "expired" : r.status,
  })) as SignatureRow[];
}
