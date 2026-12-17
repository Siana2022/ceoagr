import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createPortalLink, revokePortalLink } from "@/lib/modules/portal/staff-actions";
import { listSignatures } from "@/lib/modules/signatures/queries";
import { SignatureList } from "@/components/signatures/SignatureList";
import { fmtDate, fmtDateTime, nowMs } from "@/lib/modules/format";
import { LinkForm } from "./LinkForm";

// "Portal" tab of a contact: links, what they can see and their signatures.
export async function PortalSection({ contactId, canWrite }: { contactId: string; canWrite: boolean }) {
  const supabase = await createClient();
  const [{ data: access }, { data: cases }, signatures] = await Promise.all([
    supabase.from("portal_access").select("id, expires_at, revoked_at, last_used_at, created_at").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(20),
    supabase.from("cases").select("id, code, title, portal_visible").eq("contact_id", contactId).eq("archived", false).order("created_at", { ascending: false }).limit(50),
    listSignatures({ contactId }),
  ]);
  const now = nowMs();

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <section className="card flex flex-col gap-4 p-6">
        <h2 className="section-title">Acceso del cliente</h2>
        <p className="text-sm text-muted">El cliente entra con un enlace personal, sin contraseña. Solo ve los expedientes y documentos que compartas, sus citas y los mensajes del portal.</p>
        {canWrite && <LinkForm action={createPortalLink.bind(null, contactId)} submitLabel="Crear enlace de acceso" days={90} />}
        <ul className="flex flex-col divide-y divide-slate-100 text-sm">
          {(access ?? []).map((a) => {
            const active = !a.revoked_at && Date.parse(a.expires_at) > now;
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>
                  Creado el {fmtDate(a.created_at)} · <span className={active ? "text-emerald-700" : "text-muted"}>{a.revoked_at ? "anulado" : active ? `activo hasta el ${fmtDate(a.expires_at)}` : "caducado"}</span>
                  <span className="block text-xs text-muted">{a.last_used_at ? `Último acceso: ${fmtDateTime(a.last_used_at)}` : "Sin usar"}</span>
                </span>
                {canWrite && active && <form action={revokePortalLink.bind(null, contactId, a.id)}><button type="submit" className="link-danger">Anular</button></form>}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <h2 className="section-title">Expedientes</h2>
        <ul className="flex flex-col divide-y divide-slate-100 text-sm">
          {(cases ?? []).map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2">
              <Link href={`/cases/${c.id}`} className="link">{c.code} · {c.title}</Link>
              <span className={c.portal_visible ? "text-emerald-700" : "text-muted"}>{c.portal_visible ? "Compartido" : "No compartido"}</span>
            </li>
          ))}
          {!cases?.length && <li className="text-muted">Este contacto no tiene expedientes.</li>}
        </ul>
      </section>

      {signatures.length > 0 && (
        <section className="card flex flex-col gap-3 p-6">
          <h2 className="section-title">Firmas</h2>
          <SignatureList rows={signatures} back={`/contacts/${contactId}?tab=portal`} canWrite={canWrite} />
        </section>
      )}
    </div>
  );
}
