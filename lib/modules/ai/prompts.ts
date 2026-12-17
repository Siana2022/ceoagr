export type CaseSummaryInput = {
  title: string;
  code: string;
  typeName: string;
  statusLabel: string;
  priorityLabel: string;
  contactName: string | null;
  dueDate: string | null;
  budgetHours: number | null;
  loggedHours: number;
  openTaskTitles: string[];
};

export function buildCaseSummaryPrompt(c: CaseSummaryInput): string {
  const lines = [
    `Expediente: ${c.title} (${c.code}, tipo ${c.typeName})`,
    `Estado: ${c.statusLabel}. Prioridad: ${c.priorityLabel}.`,
    c.contactName ? `Cliente: ${c.contactName}.` : null,
    c.dueDate ? `Fecha límite: ${c.dueDate}.` : null,
    c.budgetHours != null ? `Horas presupuestadas: ${c.budgetHours}. Horas registradas: ${c.loggedHours}.` : `Horas registradas: ${c.loggedHours}.`,
    c.openTaskTitles.length
      ? `Tareas pendientes: ${c.openTaskTitles.join("; ")}.`
      : "No hay tareas pendientes.",
  ].filter(Boolean);

  return [
    "Eres el asistente interno de una ingeniería. Resume el estado de este expediente en español, en un párrafo breve (máximo 4 frases), claro y profesional, pensado para que un responsable lo lea en diez segundos. No inventes datos que no se te dan.",
    "",
    lines.join("\n"),
  ].join("\n");
}

export type ContactSummaryInput = {
  name: string;
  kindLabel: string;
  tags: string[];
  source: string | null;
  openCaseTitles: string[];
  openOpportunityTitles: string[];
};

export function buildContactSummaryPrompt(c: ContactSummaryInput): string {
  const lines = [
    `Contacto: ${c.name} (${c.kindLabel}).`,
    c.tags.length ? `Etiquetas: ${c.tags.join(", ")}.` : null,
    c.source ? `Origen: ${c.source}.` : null,
    c.openCaseTitles.length ? `Expedientes activos: ${c.openCaseTitles.join("; ")}.` : "Sin expedientes activos.",
    c.openOpportunityTitles.length ? `Oportunidades abiertas: ${c.openOpportunityTitles.join("; ")}.` : null,
  ].filter(Boolean);

  return [
    "Eres el asistente interno de una ingeniería. Resume quién es este contacto en español, en un párrafo breve (máximo 3 frases), a partir únicamente de estos datos. No inventes información que no se te da.",
    "",
    lines.join("\n"),
  ].join("\n");
}
