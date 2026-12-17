import { z } from "zod";

const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : (v ?? null));
const uuidOrNull = z.preprocess(emptyToNull, z.uuid().nullable());
const oneLine = (max: number) => z.string().trim().max(max).refine((s) => !/[\r\n]/.test(s), "Debe ir en una sola línea");

export const sendSchema = z
  .object({
    channel: z.enum(["email", "whatsapp", "portal", "phone", "note"]),
    contact_id: z.uuid(),
    case_id: uuidOrNull,
    to: z.preprocess(emptyToNull, oneLine(320).nullable()),
    subject: z.preprocess(emptyToNull, oneLine(200).nullable()),
    body: z.string().trim().min(1, "Escribe el mensaje").max(10000),
    template_id: uuidOrNull,
    document_ids: z.array(z.uuid()).max(10),
  })
  .superRefine((v, ctx) => {
    if (v.channel === "email") {
      if (!v.to || !z.email().safeParse(v.to).success) ctx.addIssue({ code: "custom", message: "Indica un email válido", path: ["to"] });
      if (!v.subject) ctx.addIssue({ code: "custom", message: "Indica el asunto", path: ["subject"] });
    }
    if (v.channel === "whatsapp" && v.document_ids.length) {
      ctx.addIssue({ code: "custom", message: "Los adjuntos solo se pueden enviar por email o por el portal", path: ["document_ids"] });
    }
  });

export const templateSchema = z
  .object({
    name: z.string().trim().min(1, "Indica un nombre").max(120),
    channel: z.enum(["email", "whatsapp"]),
    subject: z.preprocess(emptyToNull, oneLine(200).nullable()),
    body: z.string().trim().min(1, "Escribe el texto").max(10000),
    wa_template: z.preprocess(
      emptyToNull,
      z.string().trim().max(200).regex(/^[a-z0-9_]+$/, "El nombre de la plantilla de Meta solo lleva minúsculas, números y _").nullable(),
    ),
    wa_language: z.preprocess((v) => emptyToNull(v) ?? "es", z.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/, "Idioma no válido (ej.: es)")),
    wa_params: z.preprocess(
      (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : []),
      z.array(z.string().regex(/^[a-zA-Z0-9_.]+$/, "Variable no válida")).max(20),
    ),
  })
  .refine((v) => v.channel !== "email" || !!v.subject, { message: "Los emails necesitan asunto", path: ["subject"] });

export const ruleSchema = z.object({
  kind: z.enum(["appointment_created", "appointment_before", "quote_expiring", "invoice_overdue"]),
  offset_hours: z.coerce.number().int().min(0).max(2160),
  template_id: z.uuid("Elige una plantilla"),
});
