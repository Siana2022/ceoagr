"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeFileName } from "@/lib/modules/documents/storage";
import { BLOCKED_EXTENSIONS, MAX_FILE_BYTES } from "@/lib/modules/documents/types";
import { clientIpFrom } from "@/lib/modules/booking/schema";
import { completeInternalSignature } from "@/lib/modules/signatures/sign";
import { signFormSchema } from "@/lib/modules/signatures/schema";
import { getPortalSession, PORTAL_COOKIE, resolveToken, type PortalSession } from "./session";

// Actions called by clients from the portal. Each one re-checks the link.

export type PortalState = { ok?: string; error?: string } | undefined;

const EXPIRED = "Tu enlace de acceso ha caducado. Pide uno nuevo.";
const DAILY_LIMIT = 30;

export async function enterPortal(token: string): Promise<{ error: string }> {
  const s = await resolveToken(token);
  if (!s) return { error: "Este enlace no es válido o ha caducado. Pide uno nuevo a tu contacto en la empresa." };
  (await cookies()).set(PORTAL_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/portal",
    expires: new Date(s.expiresAt),
  });
  redirect("/portal");
}

export async function leavePortal() {
  (await cookies()).delete({ name: PORTAL_COOKIE, path: "/portal" });
  redirect("/portal/entrar");
}

// Messages and files from one client in the last 24 hours, so a leaked link cannot flood the app.
async function overLimit(s: PortalSession) {
  const admin = createAdminClient();
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin.from("messages").select("id", { count: "exact", head: true })
    .eq("contact_id", s.contact.id).eq("channel", "portal").eq("direction", "in").gt("created_at", since);
  return (count ?? 0) >= DAILY_LIMIT;
}

async function notifyTeam(s: PortalSession, body: string) {
  const { error } = await createAdminClient().from("messages").insert({
    org_id: s.orgId, contact_id: s.contact.id, channel: "portal", direction: "in", status: "received", body, from_address: "Portal", created_by: null,
  });
  return !error;
}

export async function sendPortalMessage(_prev: PortalState, fd: FormData): Promise<PortalState> {
  const s = await getPortalSession();
  if (!s) return { error: EXPIRED };
  const body = z.string().trim().min(1).max(5000).safeParse(fd.get("body"));
  if (!body.success) return { error: "Escribe un mensaje (máximo 5000 caracteres)." };
  if (await overLimit(s)) return { error: "Has enviado muchos mensajes hoy. Inténtalo mañana o llámanos." };
  if (!(await notifyTeam(s, body.data))) return { error: "No se pudo enviar. Inténtalo de nuevo." };
  revalidatePath("/portal");
  return { ok: "Mensaje enviado. Te responderemos lo antes posible." };
}

const folder = (s: PortalSession) => `org/${s.orgId}/portal/${s.contact.id}/`;

// The file goes straight from the browser to storage: the server only signs the permission.
export async function startPortalUpload(name: string, size: number): Promise<{ path: string; url: string } | { error: string }> {
  const s = await getPortalSession();
  if (!s) return { error: EXPIRED };
  if (typeof name !== "string" || name.length > 200 || !(size > 0)) return { error: "Archivo no válido." };
  if (size > MAX_FILE_BYTES) return { error: "El archivo supera los 20 MB." };
  const { base, ext } = safeFileName(name);
  if (BLOCKED_EXTENSIONS.includes(ext)) return { error: "Este tipo de archivo no está permitido." };
  if (await overLimit(s)) return { error: "Has enviado muchos archivos hoy. Inténtalo mañana." };
  const path = `${folder(s)}${randomUUID()}-${base}${ext ? `.${ext}` : ""}`;
  const { data, error } = await createAdminClient().storage.from("documents").createSignedUploadUrl(path);
  return error || !data ? { error: "No se pudo preparar la subida." } : { path, url: data.signedUrl };
}

export async function finishPortalUpload(path: string, name: string): Promise<PortalState> {
  const s = await getPortalSession();
  if (!s) return { error: EXPIRED };
  if (typeof path !== "string" || !path.startsWith(folder(s)) || path.includes("..") || typeof name !== "string") return { error: "Archivo no válido." };
  const admin = createAdminClient();
  const { data: info } = await admin.storage.from("documents").info(path);
  if (!info) return { error: "El archivo no llegó a subirse." };
  if (Number(info.size ?? 0) > MAX_FILE_BYTES) {
    await admin.storage.from("documents").remove([path]);
    return { error: "El archivo supera los 20 MB." };
  }
  const clean = name.replace(/[\r\n\t]/g, " ").trim().slice(0, 200) || "archivo";
  const { error } = await admin.from("documents").insert({
    org_id: s.orgId, contact_id: s.contact.id, name: clean, storage_path: path, mime_type: info.contentType ?? "application/octet-stream",
    size_bytes: info.size ?? null, tags: ["portal"], portal_visible: true, created_by: null,
  });
  if (error) return { error: "No se pudo registrar el archivo." };
  await notifyTeam(s, `Ha subido el documento «${clean}».`);
  revalidatePath("/portal");
  return { ok: `«${clean}» enviado.` };
}

export async function signDocument(requestId: string, _prev: PortalState, fd: FormData): Promise<PortalState> {
  const s = await getPortalSession();
  if (!s) return { error: EXPIRED };
  const parsed = signFormSchema.safeParse({
    name: fd.get("name"), tax_id: fd.get("tax_id"), consent: fd.get("consent") === "on", signature: fd.get("signature"),
  });
  if (!z.uuid().safeParse(requestId).success) return { error: "Solicitud no válida." };
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const h = await headers();
  const r = await completeInternalSignature(s, requestId, parsed.data, { ip: clientIpFrom(h), userAgent: (h.get("user-agent") ?? "").slice(0, 400) });
  if (r.error) return { error: r.error };
  redirect("/portal?firmado=1");
}

export async function declineDocument(requestId: string, fd: FormData) {
  const s = await getPortalSession();
  if (!s || !z.uuid().safeParse(requestId).success) redirect("/portal/entrar");
  const admin = createAdminClient();
  const { data: mine } = await admin.from("signature_requests").select("id").eq("id", requestId).eq("contact_id", s.contact.id).eq("org_id", s.orgId).maybeSingle();
  if (mine) {
    const h = await headers();
    await admin.rpc("close_signature", {
      p_id: requestId, p_status: "declined", p_reason: String(fd.get("reason") ?? "").slice(0, 1000), p_ip: clientIpFrom(h),
      p_user_agent: (h.get("user-agent") ?? "").slice(0, 400), p_actor: null,
    });
  }
  redirect("/portal?rechazado=1");
}
