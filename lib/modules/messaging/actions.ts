"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentRole } from "@/lib/modules/session";
import { canWrite, isAdminRole, isStaffRole } from "@/lib/modules/nav";
import { channelStates } from "./queries";
import { loadMessageContext } from "./context";
import { processOutbox } from "./dispatch";
import { PROVIDERS } from "./providers";
import { normalizePhone, renderParams, renderText } from "./text";
import { ruleSchema, sendSchema, templateSchema } from "./schema";
import { STARTER_MESSAGE_TEMPLATES } from "./starters";
import type { MessageTemplate, SendChannel } from "./types";

export type SendState = { ok?: string; error?: string } | undefined;

const SETTINGS = "/settings/messaging";
const isUuid = (v: string) => z.uuid().safeParse(v).success;
const fail = (msg: string): never => redirect(`${SETTINGS}?error=${encodeURIComponent(msg)}`);

export async function sendMessage(_prev: SendState, fd: FormData): Promise<SendState> {
  const role = await getCurrentRole();
  if (!role || !canWrite(role)) return { error: "No tienes permiso para enviar mensajes" };
  const parsed = sendSchema.safeParse({
    channel: fd.get("channel"),
    contact_id: fd.get("contact_id"),
    case_id: fd.get("case_id"),
    to: fd.get("to"),
    subject: fd.get("subject"),
    body: fd.get("body"),
    template_id: fd.get("template_id"),
    document_ids: fd.getAll("document_ids"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const external = v.channel === "email" || v.channel === "whatsapp";
  if (external && !channelStates()[v.channel as SendChannel].ready) {
    return { error: "Este canal todavía no está configurado. No se ha enviado nada." };
  }

  const supabase = await createClient();
  let to = v.to;
  let wa: { wa_template: string; wa_language: string; wa_params: string[] } | null = null;
  if (v.channel === "whatsapp") {
    to = normalizePhone(v.to);
    if (!to) return { error: "El teléfono no es válido. Incluye el prefijo si no es español." };
    if (v.template_id) {
      const { data: t } = await supabase.from("message_templates").select("*").eq("id", v.template_id).eq("channel", "whatsapp").maybeSingle();
      const tpl = t as MessageTemplate | null;
      if (tpl?.wa_template) {
        const { data: orgId } = await supabase.rpc("current_org_id");
        const ctx = await loadMessageContext(supabase, { orgId, contactId: v.contact_id, caseId: v.case_id });
        wa = { wa_template: tpl.wa_template, wa_language: tpl.wa_language, wa_params: renderParams(tpl.wa_params, ctx) };
        // With an approved template Meta sends its own text, so that is what must be recorded.
        v.body = renderText(tpl.body, ctx);
      }
    }
    if (!wa) {
      const { count } = await supabase.from("messages").select("id", { count: "exact", head: true })
        .eq("contact_id", v.contact_id).eq("channel", "whatsapp").eq("direction", "in")
        .gt("created_at", new Date(Date.now() - 24 * 3_600_000).toISOString());
      if (!count) return { error: "WhatsApp solo deja escribir texto libre si el cliente os ha escrito en las últimas 24 horas. Usa una plantilla aprobada por Meta." };
    }
  }

  const { data, error } = await supabase
    .from("messages")
    .insert({
      channel: v.channel,
      status: external ? "queued" : v.channel === "portal" ? "sent" : "logged",
      contact_id: v.contact_id,
      case_id: v.case_id,
      to_address: external ? to : null,
      subject: v.channel === "email" ? v.subject : null,
      body: v.body,
      document_ids: v.channel === "email" ? v.document_ids : [],
      ...(wa ?? {}),
    })
    .select("id")
    .single();
  if (error || !data) return { error: "No se pudo guardar el mensaje. Puede que no tengas permiso." };
  revalidatePath(v.case_id ? `/cases/${v.case_id}` : `/contacts/${v.contact_id}`);
  if (!external) return { ok: v.channel === "portal" ? "Mensaje publicado en el portal del cliente." : "Anotado." };

  try {
    await processOutbox(createAdminClient(), { id: data.id });
  } catch {
    return { ok: "Mensaje en cola: se enviará en unos minutos." };
  }
  const { data: after } = await supabase.from("messages").select("status, error").eq("id", data.id).maybeSingle();
  if (after?.status === "sent") return { ok: "Mensaje enviado." };
  if (after?.status === "queued") return { ok: `Aún no ha salido: ${after.error ?? ""} Se reintentará automáticamente.` };
  return { error: after?.error ?? "No se pudo enviar el mensaje." };
}

// Fills the composer with a template already merged with the contact's data.
export async function previewMessageTemplate(templateId: string, contactId: string, caseId: string | null) {
  if (!isUuid(templateId) || !isUuid(contactId) || (caseId && !isUuid(caseId))) return null;
  const supabase = await createClient();
  const [{ data: tpl }, { data: orgId }] = await Promise.all([
    supabase.from("message_templates").select("subject, body").eq("id", templateId).maybeSingle(),
    supabase.rpc("current_org_id"),
  ]);
  if (!tpl || !orgId) return null;
  const ctx = await loadMessageContext(supabase, { orgId, contactId, caseId });
  return { subject: tpl.subject ? renderText(tpl.subject, ctx) : "", body: renderText(tpl.body, ctx) };
}

export async function testChannel(channel: SendChannel): Promise<{ ok: boolean; message: string }> {
  const role = await getCurrentRole();
  if (!role || !isAdminRole(role)) return { ok: false, message: "No autorizado." };
  if (channel !== "email" && channel !== "whatsapp") return { ok: false, message: "Canal no válido." };
  const st = PROVIDERS[channel].status();
  if (!st.configured) return { ok: false, message: `Faltan: ${st.missing.join(", ")}` };
  const r = await PROVIDERS[channel].verify();
  return { ok: r.ok, message: r.ok ? "Conexión correcta." : (r.error ?? "No se pudo conectar.") };
}

// -------------------------------------------------------------- templates

export async function saveMessageTemplate(id: string | null, fd: FormData) {
  const role = await getCurrentRole();
  if (!role || !isStaffRole(role)) redirect("/settings");
  const parsed = templateSchema.safeParse(Object.fromEntries(
    ["name", "channel", "subject", "body", "wa_template", "wa_language", "wa_params"].map((k) => [k, fd.get(k)]),
  ));
  if (!parsed.success) {
    redirect(`${SETTINGS}${id ? `?edit=${id}&` : "?"}error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  }
  const t = parsed.data;
  const isEmail = t.channel === "email";
  const row = { ...t, subject: isEmail ? t.subject : null, wa_template: isEmail ? null : t.wa_template, wa_params: isEmail ? [] : t.wa_params };
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from("message_templates").update(row).eq("id", id).select("id")
    : await supabase.from("message_templates").insert(row).select("id");
  if (error || !data?.length) fail("No se pudo guardar la plantilla");
  redirect(`${SETTINGS}?saved=1`);
}

export async function deleteMessageTemplate(id: string) {
  const supabase = await createClient();
  const { count } = await supabase.from("reminder_rules").select("id", { count: "exact", head: true }).eq("template_id", id);
  if (count) fail("Esa plantilla la usa un recordatorio. Elimina antes el recordatorio.");
  await supabase.from("message_templates").delete().eq("id", id);
  redirect(`${SETTINGS}?saved=1`);
}

export async function createStarterMessageTemplates() {
  const role = await getCurrentRole();
  if (!role || !isStaffRole(role)) redirect("/settings");
  const supabase = await createClient();
  const { error } = await supabase.from("message_templates").insert(STARTER_MESSAGE_TEMPLATES);
  if (error) fail("No se pudieron crear las plantillas");
  redirect(`${SETTINGS}?saved=1`);
}

// ------------------------------------------------------------------ rules

export async function addReminderRule(fd: FormData) {
  const role = await getCurrentRole();
  if (!role || !isAdminRole(role)) redirect(SETTINGS);
  const parsed = ruleSchema.safeParse({
    kind: fd.get("kind"),
    offset_hours: Number(fd.get("amount") || 0) * (fd.get("unit") === "days" ? 24 : 1),
    template_id: fd.get("template_id"),
  });
  if (!parsed.success) fail(parsed.error.issues[0].message);
  const supabase = await createClient();
  const { error } = await supabase.from("reminder_rules").insert(parsed.data!);
  if (error) fail("No se pudo crear el recordatorio");
  redirect(`${SETTINGS}?saved=1`);
}

export async function toggleReminderRule(id: string, active: boolean) {
  const supabase = await createClient();
  await supabase.from("reminder_rules").update({ active }).eq("id", id);
  redirect(SETTINGS);
}

export async function deleteReminderRule(id: string) {
  const supabase = await createClient();
  await supabase.from("reminder_rules").delete().eq("id", id);
  redirect(SETTINGS);
}
