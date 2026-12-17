import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isStaffRole, type AppRole } from "@/lib/modules/nav";
import { CONFIGURABLE_FIELDS, FIELD_LABELS } from "@/lib/modules/contacts/schema";
import { getRequiredFields } from "@/lib/modules/contacts/queries";
import { saveRequiredFields } from "@/lib/modules/contacts/actions";
import { getAlertThresholds } from "@/lib/modules/time/queries";
import { saveAlertThresholds } from "@/lib/modules/time/actions";
import { getExpenseRates } from "@/lib/modules/expenses/queries";
import { saveExpenseRates } from "@/lib/modules/expenses/actions";
import { buttonClass } from "@/components/form-styles";

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const sp = await searchParams;
  const supabase = await createClient();

  const { data: role } = await supabase.rpc("current_user_role");
  if (!role || !isStaffRole(role as AppRole)) redirect("/");

  const [required, thresholds, rates] = await Promise.all([getRequiredFields(), getAlertThresholds(), getExpenseRates()]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="page-title">Ajustes</h1>

      <nav aria-label="Secciones de ajustes" className="flex flex-wrap gap-2 text-sm">
        {(role === "owner" || role === "admin") && (
          <Link href="/settings/team" className="btn btn-secondary btn-sm">Equipo y usuarios</Link>
        )}
        {(role === "owner" || role === "admin") && (
          <Link href="/settings/case-types" className="btn btn-secondary btn-sm">Tipos de expediente</Link>
        )}
        {(role === "owner" || role === "admin") && (
          <Link href="/settings/rates" className="btn btn-secondary btn-sm">Tarifas por profesional</Link>
        )}
        <Link href="/settings/resources" className="btn btn-secondary btn-sm">Recursos de agenda</Link>
        <Link href="/settings/templates" className="btn btn-secondary btn-sm">Plantillas de documento</Link>
        <Link href="/settings/messaging" className="btn btn-secondary btn-sm">Mensajes y recordatorios</Link>
        {(role === "owner" || role === "admin") && (
          <Link href="/settings/invoicing" className="btn btn-secondary btn-sm">Facturación</Link>
        )}
        {(role === "owner" || role === "admin") && (
          <Link href="/settings/audit" className="btn btn-secondary btn-sm">Registro de actividad</Link>
        )}
        {(role === "owner" || role === "admin") && (
          <Link href="/settings/automations" className="btn btn-secondary btn-sm">Automatizaciones</Link>
        )}
        {(role === "owner" || role === "admin") && (
          <Link href="/settings/branding" className="btn btn-secondary btn-sm">Identidad de la empresa</Link>
        )}
        {(role === "owner" || role === "admin") && (
          <Link href="/settings/ai" className="btn btn-secondary btn-sm">Inteligencia artificial</Link>
        )}
      </nav>

      {role === "owner" || role === "admin" ? (
        <section className="card flex max-w-2xl flex-col gap-2 p-6">
          <h2 className="section-title">Equipo</h2>
          <Link href="/settings/team" className="link text-sm">Crear usuarios, cambiar roles y restablecer contraseñas</Link>
        </section>
      ) : null}

      {role === "owner" || role === "admin" ? (
        <section className="card flex max-w-2xl flex-col gap-2 p-6">
          <h2 className="section-title">Expedientes</h2>
          <Link href="/settings/case-types" className="link text-sm">Configurar tipos de expediente (estados y campos)</Link>
        </section>
      ) : null}

      <section className="card flex max-w-2xl flex-col gap-2 p-6">
        <h2 className="section-title">Documentos</h2>
        <Link href="/settings/templates" className="link text-sm">Crear y editar plantillas de documento (PDF)</Link>
      </section>

      <section className="card flex max-w-2xl flex-col gap-2 p-6">
        <h2 className="section-title">Agenda</h2>
        <Link href="/settings/resources" className="link text-sm">Gestionar recursos (profesionales, salas, equipos)</Link>
      </section>

      <section className="card flex max-w-2xl flex-col gap-3 p-6">
        <h2 className="section-title">Alertas de desviación de horas</h2>
        <p className="text-sm text-muted">
          Se avisa al responsable del expediente y a los administradores cuando un proyecto consume estos porcentajes de sus horas presupuestadas.
        </p>
        <form action={saveAlertThresholds} className="flex flex-wrap items-end gap-3">
          <label className="field">
            Porcentajes (separados por comas)
            <input name="thresholds" defaultValue={thresholds.join(", ")} className="input w-56" />
          </label>
          <button type="submit" className="btn btn-secondary">Guardar</button>
        </form>
      </section>

      {(role === "owner" || role === "admin") && (
        <section className="card flex max-w-2xl flex-col gap-3 p-6">
          <h2 className="section-title">Tarifas de gastos</h2>
          <p className="text-sm text-muted">
            Importes por defecto de kilometraje y dietas. Los valores iniciales son los límites exentos de Hacienda: confírmalos con vuestro asesor. Un cambio solo afecta a los gastos nuevos.
          </p>
          <form action={saveExpenseRates} className="flex flex-wrap items-end gap-3">
            <label className="field">€ por km<input name="km_rate" inputMode="decimal" defaultValue={String(rates.km_rate).replace(".", ",")} className="input w-28" /></label>
            <label className="field">Dieta (€/día)<input name="dieta" inputMode="decimal" defaultValue={String(rates.dieta).replace(".", ",")} className="input w-28" /></label>
            <label className="field">Dieta con pernocta<input name="dieta_overnight" inputMode="decimal" defaultValue={String(rates.dieta_overnight).replace(".", ",")} className="input w-32" /></label>
            <button type="submit" className="btn btn-secondary">Guardar</button>
          </form>
        </section>
      )}

      <section className="card flex max-w-2xl flex-col gap-3 p-6">
        <h2 className="section-title">Contactos: campos obligatorios</h2>
        <p className="text-sm text-muted">El nombre y el tipo son siempre obligatorios. Marca qué otros campos deben rellenarse.</p>
        {sp.saved && <p role="status" className="alert-ok">Cambios guardados.</p>}
        {sp.error && <p role="alert" className="alert-error">No se pudieron guardar los cambios.</p>}
        <form action={saveRequiredFields} className="flex flex-col gap-2">
          {CONFIGURABLE_FIELDS.map((f) => (
            <label key={f} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="required" value={f} defaultChecked={required.includes(f)} />
              {FIELD_LABELS[f]}
            </label>
          ))}
          <div className="mt-2 w-40">
            <button type="submit" className={buttonClass}>Guardar</button>
          </div>
        </form>
      </section>

    </div>
  );
}
