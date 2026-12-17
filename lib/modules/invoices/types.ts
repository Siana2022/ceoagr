export type Address = Record<string, string | undefined> | null;
export type TaxRow = { rate: number; base: number; tax: number };
export type PaymentStatus = "pending" | "partial" | "paid";
export type AeatType = "F1" | "R1" | "R2" | "R3" | "R4";

export type Invoice = {
  id: string;
  org_id: string;
  contact_id: string;
  case_id: string | null;
  quote_id: string | null;
  kind: "standard" | "rectifying";
  aeat_type: AeatType;
  rectifies_id: string | null;
  rectify_reason: string | null;
  status: "draft" | "issued";
  number: string | null;
  issue_date: string | null;
  operation_date: string | null;
  due_date: string | null;
  notes: string | null;
  tax_note: string | null;
  irpf_rate: number;
  subtotal: number;
  tax_total: number;
  irpf_total: number;
  total: number;
  tax_breakdown: TaxRow[];
  paid_amount: number;
  payment_status: PaymentStatus;
  issuer: { name: string; tax_id: string; address: string; email?: string; phone?: string } | null;
  customer: { name: string; tax_id: string; address: Address } | null;
  payment_info: string | null;
  footer: string | null;
  record_hash: string | null;
  document_id: string | null;
};

export type InvoiceLine = { id: string; description: string; quantity: number; unit_price: number; tax_rate: number; amount: number };
export type InvoicePayment = { id: string; paid_on: string; amount: number; method: PaymentMethod; note: string | null };
export type InvoiceSettings = { series: string; rectifying_series: string; due_days: number; irpf_rate: number; iban: string | null; footer: string | null };

export const DEFAULT_SETTINGS: InvoiceSettings = { series: "F", rectifying_series: "R", due_days: 30, irpf_rate: 0, iban: null, footer: null };
export const TAX_RATES = [21, 10, 4, 0] as const;

export const METHOD_LABELS = { transfer: "Transferencia", card: "Tarjeta", cash: "Efectivo", direct_debit: "Domiciliación", other: "Otro" } as const;
export type PaymentMethod = keyof typeof METHOD_LABELS;

// Short wording of the cases in art. 80 of the VAT Act, as the AEAT groups them.
export const RECTIFY_TYPES: { value: Exclude<AeatType, "F1">; label: string }[] = [
  { value: "R1", label: "R1 · Error, devolución, descuento o anulación de la operación" },
  { value: "R2", label: "R2 · Concurso de acreedores del cliente" },
  { value: "R3", label: "R3 · Deuda incobrable" },
  { value: "R4", label: "R4 · Otras causas" },
];

export type InvoiceState = "draft" | "rectifying" | "paid" | "partial" | "overdue" | "pending";
export const STATE_LABELS: Record<InvoiceState, string> = {
  draft: "Borrador", rectifying: "Rectificativa", paid: "Cobrada", partial: "Cobro parcial", overdue: "Vencida", pending: "Pendiente",
};

export function invoiceState(i: Pick<Invoice, "status" | "kind" | "payment_status" | "due_date">, today: string): InvoiceState {
  if (i.status === "draft") return "draft";
  if (i.kind === "rectifying") return "rectifying";
  if (i.payment_status === "paid") return "paid";
  if (i.due_date && i.due_date < today) return "overdue";
  return i.payment_status;
}

export const ISSUE_ERRORS: Record<string, string> = {
  invoice_without_lines: "Añade al menos una línea antes de emitir.",
  invoice_total_not_positive: "El total tiene que ser mayor que cero.",
  tax_note_required: "Hay líneas sin IVA: indica el motivo legal (por ejemplo, la exención o la inversión del sujeto pasivo).",
  operation_date_in_future: "La fecha de la operación no puede ser futura.",
  issuer_data_missing: "Faltan los datos fiscales de tu empresa (razón social, NIF y dirección). Complétalos en Ajustes → Identidad de la empresa.",
  customer_data_missing: "Al cliente le falta el NIF o la dirección. Complétalos en su ficha.",
  rectify_reason_required: "Indica el motivo de la rectificación.",
  rectifying_amount_invalid: "El importe debe ser negativo y no puede superar lo que queda de la factura original.",
  invoice_not_draft: "Esta factura ya está emitida.",
  invoice_not_issued: "Solo se pueden rectificar facturas emitidas.",
  forbidden: "Solo los administradores pueden emitir facturas.",
};
export const issueError = (message: string | undefined) =>
  ISSUE_ERRORS[Object.keys(ISSUE_ERRORS).find((k) => message?.includes(k)) ?? ""] ?? "No se pudo completar la operación.";
