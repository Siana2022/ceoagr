import { z } from "zod";

export const CONSENT_TEXT =
  "He leído el documento, estoy de acuerdo con su contenido y lo firmo electrónicamente. Acepto que se guarden mi nombre, mi NIF, la fecha, mi dirección IP y mi navegador como prueba de la firma.";

const MAX_PNG_BYTES = 200 * 1024;

export const isPng = (b: Uint8Array) =>
  b.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v);

export const signFormSchema = z.object({
  name: z.string().trim().min(3, "Escribe tu nombre completo").max(120).refine((s) => !/[\r\n]/.test(s), "Nombre no válido"),
  tax_id: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{5,20}$/, "Escribe tu NIF o documento de identidad"),
  consent: z.literal(true, "Tienes que aceptar para poder firmar"),
  signature: z
    .string("Dibuja tu firma")
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/, "Dibuja tu firma")
    .max(Math.ceil((MAX_PNG_BYTES * 4) / 3) + 30, "La firma ocupa demasiado")
    .refine((s) => isPng(Buffer.from(s.slice(22), "base64")), "Dibuja tu firma"),
});
export type SignForm = z.output<typeof signFormSchema>;
