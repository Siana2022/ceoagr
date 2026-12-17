export type Channel = "email" | "whatsapp" | "portal" | "phone" | "note";
export type SendChannel = "email" | "whatsapp";
export type MessageStatus =
  | "queued" | "sending" | "sent" | "delivered" | "read" | "failed" | "cancelled" | "received" | "logged";

export const CHANNEL_LABELS: Record<Channel, string> = {
  email: "Email",
  whatsapp: "WhatsApp",
  portal: "Portal de clientes",
  phone: "Llamada",
  note: "Nota",
};

export const STATUS_LABELS: Record<MessageStatus, string> = {
  queued: "Pendiente de envío",
  sending: "Enviando",
  sent: "Enviado",
  delivered: "Entregado",
  read: "Leído",
  failed: "No enviado",
  cancelled: "Cancelado",
  received: "Recibido",
  logged: "Anotado",
};

export type Message = {
  id: string;
  org_id: string;
  contact_id: string | null;
  case_id: string | null;
  channel: Channel;
  direction: "in" | "out";
  status: MessageStatus;
  to_address: string | null;
  from_address: string | null;
  subject: string | null;
  body: string;
  document_ids: string[];
  wa_template: string | null;
  wa_language: string | null;
  wa_params: string[];
  error: string | null;
  created_at: string;
  created_by: string | null;
};

export type MessageTemplate = {
  id: string;
  name: string;
  channel: SendChannel;
  subject: string | null;
  body: string;
  wa_template: string | null;
  wa_language: string;
  wa_params: string[];
};

export type ReminderKind = "appointment_created" | "appointment_before" | "quote_expiring" | "invoice_overdue";

export const REMINDER_LABELS: Record<ReminderKind, string> = {
  appointment_created: "Al crear una cita (confirmación)",
  appointment_before: "Antes de una cita",
  quote_expiring: "Antes de que caduque un presupuesto enviado",
  invoice_overdue: "Después de vencer una factura sin cobrar",
};

export type ReminderRule = {
  id: string;
  kind: ReminderKind;
  offset_hours: number;
  template_id: string;
  active: boolean;
};

// Variables available in message templates, besides the contact/case/company ones.
export const MESSAGE_VARIABLES: { key: string; label: string }[] = [
  { key: "contact.name", label: "Nombre del cliente" },
  { key: "org.name", label: "Nuestra empresa" },
  { key: "org.phone", label: "Nuestro teléfono" },
  { key: "case.code", label: "Código del expediente" },
  { key: "case.title", label: "Título del expediente" },
  { key: "appointment.title", label: "Título de la cita" },
  { key: "appointment.date", label: "Fecha de la cita" },
  { key: "appointment.time", label: "Hora de la cita" },
  { key: "appointment.resource", label: "Con quién / dónde es la cita" },
  { key: "quote.number", label: "Número de presupuesto" },
  { key: "quote.total", label: "Total del presupuesto" },
  { key: "quote.valid_until", label: "Validez del presupuesto" },
  { key: "invoice.number", label: "Número de factura" },
  { key: "invoice.total", label: "Total de la factura" },
  { key: "invoice.pending", label: "Pendiente de cobro" },
  { key: "invoice.due_date", label: "Vencimiento de la factura" },
  { key: "today", label: "Fecha de hoy" },
];
