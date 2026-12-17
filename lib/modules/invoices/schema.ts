import { z } from "zod";
import { isDateString } from "@/lib/modules/format";
import { TAX_RATES } from "./types";

// Accepts Spanish and plain notation: "1.234,50", "1234,5" and "1234.50".
export function parseDecimal(v: unknown): number {
  const s = String(v ?? "").replace(/[\s€]/g, "");
  if (!s) return Number.NaN;
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
}

const emptyToNull = (v: unknown) => (typeof v === "string" && !v.trim() ? null : (v ?? null));
const text = (max: number) => z.preprocess(emptyToNull, z.string().trim().max(max, "Texto demasiado largo").nullable());
const date = z.preprocess(emptyToNull, z.string().refine(isDateString, "Fecha no válida").nullable());
const number = (msg: string, min: number, max: number) => z.preprocess(parseDecimal, z.number(msg).min(min, msg).max(max, msg));

export const invoiceMetaSchema = z.object({
  operation_date: date,
  due_date: date,
  irpf_rate: number("Retención no válida", 0, 50),
  tax_note: text(500),
  notes: text(4000),
});

export const invoiceLineSchema = z.object({
  description: z.string().trim().min(1, "Indica el concepto").max(2000, "Concepto demasiado largo"),
  quantity: number("Cantidad no válida", -1_000_000, 1_000_000),
  unit_price: number("Precio no válido", -100_000_000, 100_000_000),
  tax_rate: z.coerce.number().refine((n) => (TAX_RATES as readonly number[]).includes(n), "IVA no válido"),
});

export const paymentSchema = z.object({
  paid_on: z.string().refine(isDateString, "Fecha no válida"),
  amount: number("Importe no válido", -100_000_000, 100_000_000).refine((n) => n !== 0, "Importe no válido"),
  method: z.enum(["transfer", "card", "cash", "direct_debit", "other"]),
  note: text(500),
});

const series = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,6}$/, "La serie debe tener entre 1 y 6 letras o números");
export const invoiceSettingsSchema = z
  .object({
    series,
    rectifying_series: series,
    due_days: z.coerce.number("Días no válidos").int().min(0).max(365),
    irpf_rate: number("Retención no válida", 0, 50),
    iban: text(60),
    footer: text(2000),
  })
  .refine((v) => v.series !== v.rectifying_series, "Las rectificativas necesitan una serie distinta");

export type QuoteForInvoice = { number: string; title: string; tax_rate: number; subtotal: number; lines: { description: string; quantity: number; unit_price: number }[] };

// 100 % copies the quote's lines; a smaller share (advance, milestone) becomes one line.
export function linesFromQuote(q: QuoteForInvoice, percent: number) {
  if (percent >= 100) return q.lines.map((l, position) => ({ ...l, tax_rate: q.tax_rate, position }));
  return [{
    description: `${String(percent).replace(".", ",")} % del presupuesto ${q.number}: ${q.title}`,
    quantity: 1, unit_price: Math.round(q.subtotal * percent) / 100, tax_rate: q.tax_rate, position: 0,
  }];
}
