import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { hashToken, isToken } from "./token";

export const PORTAL_COOKIE = "portal";

export type PortalSession = {
  accessId: string;
  orgId: string;
  contact: { id: string; name: string; tax_id: string | null };
  org: { name: string; color: string; logo: string | null; phone: string; email: string };
};

type AccessRow = {
  id: string;
  org_id: string;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  contacts: { id: string; name: string; tax_id: string | null; archived: boolean } | null;
  organizations: { name: string; settings: { branding?: Record<string, string> } | null } | null;
};

export async function resolveToken(token: unknown): Promise<(PortalSession & { expiresAt: string }) | null> {
  if (!isToken(token) || !hasAdminKey()) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("portal_access")
    .select("id, org_id, expires_at, revoked_at, last_used_at, contacts(id, name, tax_id, archived), organizations(name, settings)")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  const a = data as unknown as AccessRow | null;
  if (!a?.contacts || !a.organizations || a.revoked_at || a.contacts.archived || Date.parse(a.expires_at) <= Date.now()) return null;
  if (!a.last_used_at || Date.now() - Date.parse(a.last_used_at) > 600_000) {
    await admin.from("portal_access").update({ last_used_at: new Date().toISOString() }).eq("id", a.id);
  }
  const b = a.organizations.settings?.branding ?? {};
  return {
    accessId: a.id,
    orgId: a.org_id,
    contact: { id: a.contacts.id, name: a.contacts.name, tax_id: a.contacts.tax_id },
    org: {
      name: b.legal_name || a.organizations.name,
      color: /^#[0-9a-f]{6}$/i.test(b.color ?? "") ? b.color : "#003366",
      logo: b.logo_data ?? null,
      phone: b.phone ?? "",
      email: b.email ?? "",
    },
    expiresAt: a.expires_at,
  };
}

// Checked against the database on every request: revoking a link has immediate effect.
export const getPortalSession = cache(async () => resolveToken((await cookies()).get(PORTAL_COOKIE)?.value));

export async function requirePortal(): Promise<PortalSession> {
  const s = await getPortalSession();
  if (!s) redirect("/portal/entrar");
  return s;
}
