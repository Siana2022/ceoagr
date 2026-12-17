"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/modules/session";
import { isAdminRole } from "@/lib/modules/nav";
import { getCase } from "@/lib/modules/cases/queries";
import { getContact } from "@/lib/modules/contacts/queries";
import { CONTACT_KIND_LABELS } from "@/lib/modules/contacts/types";
import { getCaseMinutes } from "@/lib/modules/time/queries";
import { listCases } from "@/lib/modules/cases/queries";
import { listOpportunities } from "@/lib/modules/opportunities/queries";
import { listTasks } from "@/lib/modules/tasks/queries";
import { PRIORITY_LABELS } from "@/lib/modules/cases/types";
import { fmtDate } from "@/lib/modules/format";
import { aiSettingsSchema } from "./schema";
import { getOrgAiSettings } from "./queries";
import { generateCompletion, listOllamaModels, type AiResult } from "./client";
import { buildCaseSummaryPrompt, buildContactSummaryPrompt } from "./prompts";

export async function saveAiSettings(fd: FormData) {
  const role = await getCurrentRole();
  if (!role || !isAdminRole(role)) redirect("/settings");

  const parsed = aiSettingsSchema.safeParse({
    enabled: fd.get("enabled") === "on",
    endpoint: typeof fd.get("endpoint") === "string" ? fd.get("endpoint") : "",
    model: typeof fd.get("model") === "string" ? fd.get("model") : "",
  });
  if (!parsed.success) {
    redirect(`/settings/ai?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Datos no válidos")}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_org_ai_settings", { p_settings: parsed.data });
  redirect(error ? "/settings/ai?error=" + encodeURIComponent("No se pudo guardar") : "/settings/ai?saved=1");
}

export async function testAiConnection(endpoint: string): Promise<AiResult<string[]>> {
  const role = await getCurrentRole();
  if (!role || !isAdminRole(role)) return { ok: false, error: "No autorizado." };
  const parsed = aiSettingsSchema.shape.endpoint.safeParse(endpoint);
  if (!parsed.success || !parsed.data) return { ok: false, error: "URL no válida." };
  return listOllamaModels(parsed.data);
}

async function requireAi(): Promise<AiResult<{ endpoint: string; model: string }>> {
  const settings = await getOrgAiSettings();
  if (!settings.enabled || !settings.endpoint || !settings.model) {
    return { ok: false, error: "La IA propia no está activada. Configúrala en Ajustes → Inteligencia artificial." };
  }
  return { ok: true, value: { endpoint: settings.endpoint, model: settings.model } };
}

export async function summarizeCase(caseId: string): Promise<AiResult<string>> {
  if (!z.uuid().safeParse(caseId).success) return { ok: false, error: "Expediente no válido." };
  const ai = await requireAi();
  if (!ai.ok) return ai;

  const found = await getCase(caseId);
  if (!found) return { ok: false, error: "Expediente no encontrado." };
  const { kase: c, contact, type } = found;

  const [minutesMap, openTasks] = await Promise.all([
    getCaseMinutes([caseId]),
    listTasks({ caseId, state: "open", limit: 10 }),
  ]);
  const loggedHours = Math.round(((minutesMap.get(caseId) ?? 0) / 60) * 10) / 10;
  const status = type.pipeline.find((s) => s.key === c.status);

  const prompt = buildCaseSummaryPrompt({
    title: c.title,
    code: c.code,
    typeName: type.name,
    statusLabel: status?.label ?? c.status,
    priorityLabel: PRIORITY_LABELS[c.priority],
    contactName: contact?.name ?? null,
    dueDate: c.due_at ? fmtDate(c.due_at) : null,
    budgetHours: c.budget_hours ?? null,
    loggedHours,
    openTaskTitles: openTasks.rows.map((t) => t.title),
  });

  return generateCompletion(ai.value.endpoint, ai.value.model, prompt);
}

export async function summarizeContact(contactId: string): Promise<AiResult<string>> {
  if (!z.uuid().safeParse(contactId).success) return { ok: false, error: "Contacto no válido." };
  const ai = await requireAi();
  if (!ai.ok) return ai;

  const found = await getContact(contactId);
  if (!found) return { ok: false, error: "Contacto no encontrado." };
  const { contact } = found;

  const [cases, opportunities] = await Promise.all([
    listCases({ contactId, archived: false, all: true }),
    listOpportunities({ contactId, archived: false, limit: 20 }),
  ]);

  const prompt = buildContactSummaryPrompt({
    name: contact.name,
    kindLabel: CONTACT_KIND_LABELS[contact.kind],
    tags: contact.tags,
    source: contact.source,
    openCaseTitles: cases.rows.map((c) => c.title),
    openOpportunityTitles: opportunities.rows.map((o) => o.title),
  });

  return generateCompletion(ai.value.endpoint, ai.value.model, prompt);
}
