import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/modules/session";
import { isAdminRole } from "@/lib/modules/nav";
import { loadOrg } from "@/lib/modules/documents/generate";
import { saveInvoiceSettings } from "@/lib/modules/invoices/actions";
import { getInvoiceSettings } from "@/lib/modules/invoices/queries";

export default async function InvoicingSettingsPage({ searchParams }: PageProps<"/settings/invoicing">) {
  const role = await getCurrentRole();
  if (!role || !isAdminRole(role)) redirect("/");
  const [sp, s, org] = [await searchParams, await getInvoiceSettings(), await loadOrg(await createClient())];
  const b = org.branding;
  const complete = b.legal_name && b.tax_id && b.address;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <Link href="/settings" className="link text-sm">← Ajustes</Link>
        <h1 className="page-title mt-1">Facturación</h1>
      </div>
      {sp.saved && <p role="status" className="alert-ok">Cambios guardados.</p>}
      {typeof sp.error === "string" && <p role="alert" className="alert-error">{sp.error}</p>}
      <p className="alert-error"><strong>Antes de emitir facturas reales, valídalo con vuestro asesor.</strong> La conexión VERI*FACTU con la AEAT no está activa: los registros se guardan encadenados, pero no se envían, y las facturas no llevan el código QR.</p>

      <section className="card flex flex-col gap-2 p-6 text-sm">
        <h2 className="section-title">Datos fiscales del emisor</h2>
        <p>{complete ? `${b.legal_name} · ${b.tax_id} · ${b.address}` : "Faltan la razón social, el NIF o la dirección: sin ellos no se puede emitir."}</p>
        <Link href="/settings/branding" className="link">Cambiar datos</Link>
      </section>

      <form action={saveInvoiceSettings} className="card grid gap-4 p-6 sm:grid-cols-2">
        <label className="field">Serie de facturas<input name="series" required maxLength={6} defaultValue={s.series} className="input" /></label>
        <label className="field">Serie de rectificativas<input name="rectifying_series" required maxLength={6} defaultValue={s.rectifying_series} className="input" /></label>
        <label className="field">Vencimiento (días)<input name="due_days" type="number" min={0} max={365} required defaultValue={s.due_days} className="input" /></label>
        <label className="field">Retención IRPF por defecto (%)<input name="irpf_rate" inputMode="decimal" required defaultValue={String(s.irpf_rate).replace(".", ",")} className="input" /></label>
        <label className="field sm:col-span-2">Cuenta para transferencias (IBAN)<input name="iban" maxLength={60} defaultValue={s.iban ?? ""} className="input" /></label>
        <label className="field sm:col-span-2">Texto al pie de la factura<textarea name="footer" rows={3} maxLength={2000} defaultValue={s.footer ?? ""} className="input" /></label>
        <p className="text-sm text-muted sm:col-span-2">La numeración empieza en 1 cada año, por ejemplo F2026-0001. Si ya habéis facturado este año con otro programa, usa una serie distinta para no repetir números.</p>
        <div><button type="submit" className="btn btn-primary">Guardar</button></div>
      </form>
    </div>
  );
}
