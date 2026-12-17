import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentRole } from "@/lib/modules/session";
import { isAdminRole, isStaffRole } from "@/lib/modules/nav";
import { channelStates, getMessageTemplate, listMessageTemplates, listReminderRules } from "@/lib/modules/messaging/queries";
import {
  addReminderRule, createStarterMessageTemplates, deleteMessageTemplate, deleteReminderRule, saveMessageTemplate, toggleReminderRule,
} from "@/lib/modules/messaging/actions";
import { CHANNEL_LABELS, MESSAGE_VARIABLES, REMINDER_LABELS, type ReminderKind } from "@/lib/modules/messaging/types";
import { TestChannelButton } from "@/components/messaging/TestChannelButton";

const offsetText = (kind: ReminderKind, h: number) =>
  kind === "appointment_created" ? "al momento" : h >= 24 && h % 24 === 0 ? `${h / 24} día(s)` : `${h} hora(s)`;

export default async function MessagingSettingsPage({ searchParams }: PageProps<"/settings/messaging">) {
  const role = await getCurrentRole();
  if (!role || !isStaffRole(role)) redirect("/");
  const sp = await searchParams;
  const editId = typeof sp.edit === "string" && z.uuid().safeParse(sp.edit).success ? sp.edit : null;
  const [templates, rules, editing] = await Promise.all([
    listMessageTemplates(), listReminderRules(), editId ? getMessageTemplate(editId) : Promise.resolve(null),
  ]);
  const states = channelStates();
  const admin = isAdminRole(role);
  const tplName = new Map(templates.map((t) => [t.id, `${t.name} (${CHANNEL_LABELS[t.channel]})`]));
  const channels = [
    { key: "email" as const, label: "Envío de emails", state: states.email },
    { key: "whatsapp" as const, label: "WhatsApp", state: states.whatsapp },
    { key: "inbox" as const, label: "Recepción de emails", state: states.inbox },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/settings" className="link text-sm">← Ajustes</Link>
        <h1 className="page-title mt-1">Mensajes y recordatorios</h1>
      </div>
      {sp.saved && <p role="status" className="alert-ok">Cambios guardados.</p>}
      {typeof sp.error === "string" && <p role="alert" className="alert-error">{sp.error}</p>}

      <section className="card flex max-w-3xl flex-col gap-4 p-6">
        <h2 className="section-title">Estado de los canales</h2>
        <ul className="flex flex-col divide-y divide-slate-100 text-sm">
          {channels.map((c) => (
            <li key={c.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>
                <strong>{c.label}</strong>{" "}
                <span className={c.state.ready ? "text-emerald-700" : "text-amber-700"}>{c.state.ready ? "· Configurado" : "· Sin configurar"}</span>
                {!c.state.ready && <span className="block text-xs text-muted">Falta en Vercel: {c.state.missing.join(", ")}</span>}
              </span>
              {admin && c.state.ready && c.key !== "inbox" && <TestChannelButton channel={c.key} />}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="section-title">Recordatorios automáticos</h2>
        <p className="text-sm text-muted">Se comprueban cada 5 minutos. Nunca se envía dos veces el mismo aviso, y no salen mientras el canal esté sin configurar.</p>
        <ul className="card flex max-w-3xl flex-col divide-y divide-slate-100 text-sm">
          {rules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span className={r.active ? "" : "text-muted"}>
                <strong>{REMINDER_LABELS[r.kind]}</strong> · {offsetText(r.kind, r.offset_hours)}
                <span className="block text-xs text-muted">{tplName.get(r.template_id) ?? "—"}{r.active ? "" : " · desactivado"}</span>
              </span>
              {admin && (
                <span className="flex gap-3">
                  <form action={toggleReminderRule.bind(null, r.id, !r.active)}><button type="submit" className="link">{r.active ? "Desactivar" : "Activar"}</button></form>
                  <form action={deleteReminderRule.bind(null, r.id)}><button type="submit" className="link-danger">Eliminar</button></form>
                </span>
              )}
            </li>
          ))}
          {rules.length === 0 && <li className="p-6 text-center text-muted">No hay recordatorios.</li>}
        </ul>
        {admin && templates.length > 0 && (
          <form action={addReminderRule} className="card flex max-w-3xl flex-wrap items-end gap-3 p-4">
            <label className="field">Cuándo
              <select name="kind" className="input w-72">{Object.entries(REMINDER_LABELS).map(([k, l]) => (<option key={k} value={k}>{l}</option>))}</select>
            </label>
            <label className="field">Margen<input name="amount" type="number" min={0} max={90} defaultValue={1} className="input w-20" /></label>
            <label className="field">Unidad<select name="unit" className="input w-28"><option value="days">días</option><option value="hours">horas</option></select></label>
            <label className="field">Plantilla
              <select name="template_id" required className="input w-64">{templates.map((t) => (<option key={t.id} value={t.id}>{tplName.get(t.id)}</option>))}</select>
            </label>
            <button type="submit" className="btn btn-secondary">Añadir</button>
          </form>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="section-title">Plantillas de mensaje</h2>
        <ul className="card flex max-w-3xl flex-col divide-y divide-slate-100 text-sm">
          {templates.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 p-4">
              <span><strong>{t.name}</strong> <span className="text-muted">· {CHANNEL_LABELS[t.channel]}</span></span>
              <span className="flex gap-3">
                <Link href={`/settings/messaging?edit=${t.id}#plantilla`} className="link">Editar</Link>
                <form action={deleteMessageTemplate.bind(null, t.id)}><button type="submit" className="link-danger">Eliminar</button></form>
              </span>
            </li>
          ))}
          {templates.length === 0 && (
            <li className="flex flex-col items-center gap-3 p-6 text-muted">
              Todavía no hay plantillas.
              <form action={createStarterMessageTemplates}><button type="submit" className="btn btn-primary btn-sm">Crear las plantillas de ejemplo</button></form>
            </li>
          )}
        </ul>

        <form id="plantilla" key={editing?.id ?? "new"} action={saveMessageTemplate.bind(null, editing?.id ?? null)} className="card flex max-w-3xl flex-col gap-4 p-6">
          <h3 className="font-semibold">{editing ? `Editar «${editing.name}»` : "Nueva plantilla"}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field">Nombre<input name="name" required maxLength={120} defaultValue={editing?.name} className="input" /></label>
            <label className="field">Canal<select name="channel" defaultValue={editing?.channel ?? "email"} className="input"><option value="email">Email</option><option value="whatsapp">WhatsApp</option></select></label>
          </div>
          <label className="field">Asunto (solo email)<input name="subject" maxLength={200} defaultValue={editing?.subject ?? ""} className="input" /></label>
          <label className="field">Texto<textarea name="body" required rows={8} maxLength={10000} defaultValue={editing?.body} className="input" /></label>
          <details className="text-sm">
            <summary className="link cursor-pointer">Datos que puedes insertar</summary>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {MESSAGE_VARIABLES.map((v) => (<li key={v.key}><code>{`{{${v.key}}}`}</code> <span className="text-muted">{v.label}</span></li>))}
            </ul>
          </details>
          <details className="text-sm" open={editing?.channel === "whatsapp"}>
            <summary className="link cursor-pointer">Opciones de WhatsApp</summary>
            <p className="my-2 text-muted">Para iniciar una conversación, Meta exige una plantilla aprobada por ellos. Copia aquí su nombre y, en orden, los datos que rellenan sus huecos. El texto de arriba debe coincidir con el aprobado.</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="field">Nombre en Meta<input name="wa_template" defaultValue={editing?.wa_template ?? ""} placeholder="recordatorio_cita" className="input" /></label>
              <label className="field">Idioma<input name="wa_language" defaultValue={editing?.wa_language ?? "es"} className="input" /></label>
              <label className="field">Datos, separados por comas<input name="wa_params" defaultValue={editing?.wa_params.join(", ") ?? ""} placeholder="contact.name, appointment.date" className="input" /></label>
            </div>
          </details>
          <div className="flex items-center gap-3">
            <button type="submit" className="btn btn-primary">Guardar</button>
            {editing && <Link href="/settings/messaging" className="link text-sm">Cancelar</Link>}
          </div>
        </form>
      </section>
    </div>
  );
}
