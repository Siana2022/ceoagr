"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/modules/session";
import { canWrite, isStaffRole } from "@/lib/modules/nav";
import { safeBack } from "@/lib/modules/redirect";
import { parseTags, safeFileName } from "./storage";
import { BLOCKED_EXTENSIONS, MAX_FILE_BYTES, type DocFormState } from "./types";
import { generatePdfDocument } from "./generate";
import { readTemplateForm } from "./template-schema";
import { STARTER_TEMPLATES, starterBody } from "./starters";

const uuidOrNull = (v: FormDataEntryValue | null | undefined) => {
  const s = typeof v === "string" ? v : "";
  return z.uuid().safeParse(s).success ? s : null;
};

type UploadTarget = { caseId?: string | null; contactId?: string | null; parentId?: string | null };

// Files travel from the browser straight to storage: the hosting rejects request
// bodies over 4.5 MB. The server signs the permission and registers the result.
export async function startUpload(name: string, size: number): Promise<{ path: string; url: string } | { error: string }> {
  const role = await getCurrentRole();
  if (!role || !canWrite(role)) return { error: "No tienes permiso para subir documentos" };
  if (typeof name !== "string" || !(size > 0)) return { error: "Selecciona un archivo" };
  if (size > MAX_FILE_BYTES) return { error: "El archivo supera los 20 MB" };
  const { base, ext } = safeFileName(name);
  if (BLOCKED_EXTENSIONS.includes(ext)) return { error: "Este tipo de archivo no está permitido" };
  const supabase = await createClient();
  const { data: orgId } = await supabase.rpc("current_org_id");
  if (!orgId) return { error: "No se pudo determinar la organización" };
  const path = `org/${orgId}/uploads/${randomUUID()}-${base}${ext ? `.${ext}` : ""}`;
  const { data, error } = await supabase.storage.from("documents").createSignedUploadUrl(path);
  return error || !data ? { error: "No se pudo preparar la subida" } : { path, url: data.signedUrl };
}

export async function finishUpload(
  file: { path: string; name: string; type: string; size: number }, target: UploadTarget, tags: string, back: string | null,
): Promise<DocFormState> {
  const role = await getCurrentRole();
  if (!role || !canWrite(role)) return { error: "No tienes permiso para subir documentos" };
  const supabase = await createClient();
  const { data: orgId } = await supabase.rpc("current_org_id");
  if (!orgId || typeof file?.path !== "string" || !file.path.startsWith(`org/${orgId}/uploads/`)) return { error: "Archivo no válido" };
  const ids = { caseId: uuidOrNull(target?.caseId ?? null), contactId: uuidOrNull(target?.contactId ?? null) };
  let version = { version: 1, parent_document_id: null as string | null, tags: parseTags(tags) };
  const parentId = uuidOrNull(target?.parentId ?? null);
  if (parentId) {
    const [{ data: parent }, { count }] = await Promise.all([
      supabase.from("documents").select("case_id, contact_id, version, tags").eq("id", parentId).maybeSingle(),
      supabase.from("documents").select("*", { count: "exact", head: true }).eq("parent_document_id", parentId),
    ]);
    if (!parent) return { error: "Documento no encontrado" };
    if (count) return { error: "Ya existe una versión más reciente de este documento" };
    ids.caseId = parent.case_id;
    ids.contactId = parent.contact_id;
    version = { version: parent.version + 1, parent_document_id: parentId, tags: parent.tags ?? [] };
  }
  const { data, error } = await supabase.from("documents").insert({
    case_id: ids.caseId, contact_id: ids.contactId, name: String(file.name).slice(0, 255), storage_path: file.path,
    mime_type: String(file.type || "application/octet-stream").slice(0, 200), size_bytes: Math.min(Math.max(0, Number(file.size) || 0), MAX_FILE_BYTES), ...version,
  }).select("id").single();
  if (error || !data) return { error: "No se pudo registrar el documento. Puede que no tengas permiso." };
  const fd = new FormData();
  if (back) fd.set("back", back);
  redirect(safeBack(fd, `/documents/${data.id}`));
}

async function setArchived(id: string, archived: boolean) {
  if (!z.uuid().safeParse(id).success) redirect("/documents");
  const supabase = await createClient();
  await supabase
    .from("documents")
    .update({ archived, archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id);
  redirect(archived ? "/documents" : `/documents/${id}`);
}
export async function archiveDocument(id: string) {
  await setArchived(id, true);
}
export async function restoreDocument(id: string) {
  await setArchived(id, false);
}

// ------------------------------------------------------ from a template

// Renders a template (PDF) for a case and/or contact and files it under Documentos.
export async function generateFromTemplate(fd: FormData) {
  const back = safeBack(fd, "/documents");
  const role = await getCurrentRole();
  const templateId = uuidOrNull(fd.get("template_id"));
  const caseId = uuidOrNull(fd.get("case_id"));
  const contactId = uuidOrNull(fd.get("contact_id"));
  if (!role || !canWrite(role) || !templateId || (!caseId && !contactId)) redirect(back);

  const r = await generatePdfDocument({ templateId, caseId, contactId });
  const sep = back.includes("?") ? "&" : "?";
  redirect(r.documentId ? `/documents/${r.documentId}` : `${back}${sep}error=${encodeURIComponent(r.error ?? "No se pudo generar el documento")}`);
}

// ---------------------------------------------------------- templates CRUD

async function staffOnly() {
  const role = await getCurrentRole();
  return !!role && isStaffRole(role);
}

async function clearOtherDefaults(context: string, keepId: string | null) {
  const supabase = await createClient();
  let q = supabase.from("document_templates").update({ is_default: false }).eq("context", context).eq("is_default", true);
  if (keepId) q = q.neq("id", keepId);
  await q;
}

export async function saveTemplate(id: string | null, _prev: DocFormState, fd: FormData): Promise<DocFormState> {
  if (!(await staffOnly())) return { error: "No tienes permiso" };
  if (id && !z.uuid().safeParse(id).success) return { error: "Plantilla no válida" };

  const parsed = readTemplateForm(fd);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const t = parsed.data;

  const supabase = await createClient();
  const row = {
    name: t.name,
    description: t.description,
    context: t.context,
    body: t.body,
    blocks: t.blocks,
    page_settings: t.page_settings,
    is_default: false,
    kind: "html" as const,
  };

  let savedId = id;
  if (id) {
    const { data, error } = await supabase.from("document_templates").update(row).eq("id", id).select("id");
    if (error || !data?.length) return { error: "No se pudo guardar la plantilla" };
  } else {
    const { data, error } = await supabase.from("document_templates").insert(row).select("id").single();
    if (error || !data) return { error: "No se pudo crear la plantilla" };
    savedId = data.id;
  }

  if (t.is_default && savedId) {
    await clearOtherDefaults(t.context, savedId);
    await supabase.from("document_templates").update({ is_default: true }).eq("id", savedId);
  }
  redirect("/settings/templates?saved=1");
}

export async function setDefaultTemplate(id: string) {
  if ((await staffOnly()) && z.uuid().safeParse(id).success) {
    const supabase = await createClient();
    const { data } = await supabase.from("document_templates").select("context").eq("id", id).maybeSingle();
    if (data) {
      await clearOtherDefaults(data.context, id);
      await supabase.from("document_templates").update({ is_default: true }).eq("id", id);
    }
  }
  redirect("/settings/templates?saved=1");
}

export async function duplicateTemplate(id: string) {
  if ((await staffOnly()) && z.uuid().safeParse(id).success) {
    const supabase = await createClient();
    const { data } = await supabase.from("document_templates").select("*").eq("id", id).maybeSingle();
    if (data) {
      await supabase.from("document_templates").insert({
        name: `${data.name} (copia)`,
        description: data.description,
        context: data.context,
        body: data.body,
        blocks: data.blocks,
        page_settings: data.page_settings,
        kind: "html",
        is_default: false,
      });
    }
  }
  redirect("/settings/templates?saved=1");
}

export async function deleteTemplate(id: string) {
  if ((await staffOnly()) && z.uuid().safeParse(id).success) {
    const supabase = await createClient();
    await supabase.from("document_templates").delete().eq("id", id);
  }
  redirect("/settings/templates");
}

export async function createStarterTemplates() {
  if (await staffOnly()) {
    const supabase = await createClient();
    const { data: existing } = await supabase.from("document_templates").select("name");
    const have = new Set((existing ?? []).map((t) => t.name));
    for (const t of STARTER_TEMPLATES.filter((x) => !have.has(x.name))) {
      await supabase.from("document_templates").insert({ ...t, body: starterBody(t), kind: "html" });
    }
  }
  redirect("/settings/templates?saved=1");
}
