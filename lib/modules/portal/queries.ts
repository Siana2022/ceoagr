import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PortalSession } from "./session";

// Everything here uses the service role, which skips RLS: each query MUST be
// filtered by the session's contact (and organization).

export type PortalDocument = { id: string; name: string; size_bytes: number | null; created_at: string };
export type PortalSignature = {
  id: string; document_id: string; status: "pending" | "signed" | "declined" | "cancelled"; message: string | null;
  expires_at: string; signed_at: string | null; document_name: string;
};

export async function loadPortalHome(s: PortalSession) {
  const admin = createAdminClient();
  const [{ data: cases }, { data: appts }, { data: messages }, signatures] = await Promise.all([
    admin.from("cases").select("id, code, title, status, opened_at, due_at, case_types(pipeline)")
      .eq("org_id", s.orgId).eq("contact_id", s.contact.id).eq("portal_visible", true).eq("archived", false)
      .order("created_at", { ascending: false }).limit(50),
    admin.from("appointments").select("id, title, starts_at, status, resources(name)")
      .eq("org_id", s.orgId).eq("contact_id", s.contact.id).in("status", ["pending", "confirmed"])
      .gte("starts_at", new Date().toISOString()).order("starts_at").limit(20),
    admin.from("messages").select("id, direction, body, created_at")
      .eq("org_id", s.orgId).eq("contact_id", s.contact.id).eq("channel", "portal")
      .order("created_at", { ascending: false }).limit(50),
    listPortalSignatures(s),
  ]);
  return {
    cases: (cases ?? []).map((c) => {
      const pipeline = (c.case_types as unknown as { pipeline: { key: string; label: string }[] } | null)?.pipeline ?? [];
      return { id: c.id as string, code: c.code as string, title: c.title as string, status: pipeline.find((p) => p.key === c.status)?.label ?? String(c.status), due_at: c.due_at as string | null };
    }),
    appointments: (appts ?? []).map((a) => ({
      id: a.id as string, title: a.title as string, starts_at: a.starts_at as string, confirmed: a.status === "confirmed",
      resource: (a.resources as unknown as { name: string } | null)?.name ?? "",
    })),
    messages: (messages ?? []) as { id: string; direction: "in" | "out"; body: string; created_at: string }[],
    documents: await listPortalDocuments(s),
    signatures: signatures.filter((x) => x.status === "pending" && Date.parse(x.expires_at) > Date.now()),
  };
}

export async function listPortalDocuments(s: PortalSession): Promise<PortalDocument[]> {
  const admin = createAdminClient();
  const cols = "id, name, size_bytes, created_at";
  // Shared documents of the contact, plus those of the contact's shared cases.
  const { data: cases } = await admin.from("cases").select("id").eq("org_id", s.orgId).eq("contact_id", s.contact.id).eq("portal_visible", true).limit(200);
  const base = () => admin.from("documents").select(cols).eq("org_id", s.orgId).eq("portal_visible", true).eq("archived", false).order("created_at", { ascending: false }).limit(200);
  const caseIds = (cases ?? []).map((c) => c.id);
  const [own, ofCases] = await Promise.all([
    base().eq("contact_id", s.contact.id),
    caseIds.length ? base().in("case_id", caseIds) : Promise.resolve({ data: [] }),
  ]);
  const byId = new Map([...(own.data ?? []), ...(ofCases.data ?? [])].map((d) => [d.id, d as PortalDocument]));
  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function listPortalSignatures(s: PortalSession): Promise<PortalSignature[]> {
  const { data } = await createAdminClient()
    .from("signature_requests")
    .select("id, document_id, status, message, expires_at, signed_at, documents!signature_requests_document_id_fkey(name)")
    .eq("org_id", s.orgId).eq("contact_id", s.contact.id).neq("status", "cancelled")
    .order("created_at", { ascending: false }).limit(50);
  return (data ?? []).map(({ documents, ...r }) => ({ ...r, document_name: (documents as unknown as { name: string } | null)?.name ?? "Documento" })) as PortalSignature[];
}

// Storage path of a document this client may open: shared with them, or sent to them to be signed.
export async function portalDocumentPath(s: PortalSession, documentId: string): Promise<{ path: string; name: string } | null> {
  const [shared, signatures] = await Promise.all([listPortalDocuments(s), listPortalSignatures(s)]);
  if (!shared.some((d) => d.id === documentId) && !signatures.some((r) => r.document_id === documentId)) return null;
  const { data } = await createAdminClient().from("documents").select("name, storage_path").eq("id", documentId).eq("org_id", s.orgId).maybeSingle();
  return data ? { path: data.storage_path, name: data.name } : null;
}
