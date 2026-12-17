import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { normalizePhone, renderText, textToHtml } from "@/lib/modules/messaging/text";
import { sendSchema, templateSchema } from "@/lib/modules/messaging/schema";
import { parseWhatsappWebhook, validSignature } from "@/lib/modules/messaging/inbound";
import { appointmentReminderDue } from "@/lib/modules/messaging/reminder-rules";

vi.mock("server-only", () => ({}));

describe("message text", () => {
  it("merges variables without escaping and drops unknown ones", () => {
    expect(renderText("Hola {{contact.name}}{{nope.x}}", { contact: { name: "O'Neil & Co" } })).toBe("Hola O'Neil & Co");
  });
  it("escapes HTML in emails", () => {
    const html = textToHtml('<script>x</script>\nhttps://a.es/?a=1&b=2');
    expect(html).not.toContain("<script>");
    expect(html).toContain('<a href="https://a.es/?a=1&amp;b=2">');
  });
  it("normalizes phones", () => {
    expect(normalizePhone("600 11 22 33")).toBe("34600112233");
    expect(normalizePhone("+34 600-112-233")).toBe("34600112233");
    expect(normalizePhone("0033 612345678")).toBe("33612345678");
    expect(normalizePhone("123")).toBeNull();
  });
});

describe("schemas", () => {
  const base = { channel: "email", contact_id: crypto.randomUUID(), case_id: "", to: "a@b.es", subject: "Hola", body: "x", template_id: "", document_ids: [] };
  it("validates emails and rejects header injection", () => {
    expect(sendSchema.safeParse(base).success).toBe(true);
    expect(sendSchema.safeParse({ ...base, subject: "a\r\nBcc: z@z.es" }).success).toBe(false);
    expect(sendSchema.safeParse({ ...base, to: "nope" }).success).toBe(false);
  });
  it("needs neither recipient nor subject for notes", () => {
    expect(sendSchema.safeParse({ ...base, channel: "note", to: null, subject: null }).success).toBe(true);
  });
  it("splits WhatsApp parameters", () => {
    const r = templateSchema.parse({ name: "a", channel: "whatsapp", subject: null, body: "b", wa_template: "cita", wa_language: "", wa_params: "contact.name, appointment.date" });
    expect(r.wa_params).toEqual(["contact.name", "appointment.date"]);
    expect(r.wa_language).toBe("es");
  });
});

describe("whatsapp", () => {
  it("checks the webhook signature", () => {
    const sig = "sha256=" + createHmac("sha256", "s").update("{}").digest("hex");
    expect(validSignature("{}", sig, "s")).toBe(true);
    expect(validSignature("{ }", sig, "s")).toBe(false);
    expect(validSignature("{}", null, "s")).toBe(false);
    expect(validSignature("{}", "sha256=" + createHmac("sha256", "").update("{}").digest("hex"), "")).toBe(false);
  });
  it("reads messages and receipts of our number only", () => {
    const change = (id: string) => ({ value: { metadata: { phone_number_id: id }, messages: [{ id: "m" + id, from: "34600", type: "text", text: { body: "hola" } }, { id: "i" + id, from: "34600", type: "image", image: { caption: "foto" } }], statuses: [{ id: "x", status: "read" }] } });
    const r = parseWhatsappWebhook({ entry: [{ changes: [change("1"), change("2")] }] }, "1");
    expect(r.messages).toEqual([{ id: "m1", from: "34600", text: "hola" }, { id: "i1", from: "34600", text: "[Imagen] foto" }]);
    expect(r.updates).toHaveLength(1);
    expect(parseWhatsappWebhook(null)).toEqual({ messages: [], updates: [] });
  });
  it("builds template and free-text payloads", async () => {
    const { whatsappPayload } = await import("@/lib/modules/messaging/providers/whatsapp");
    expect(whatsappPayload({ to: "34", body: "x", template: { name: "cita", language: "es", params: ["Ana", ""] } })).toMatchObject({
      type: "template", template: { name: "cita", components: [{ parameters: [{ text: "Ana" }, { text: "-" }] }] },
    });
    expect(whatsappPayload({ to: "34", body: "x", template: null })).toMatchObject({ type: "text", text: { body: "x" } });
  });
});

describe("appointment reminders", () => {
  const h = 3_600_000;
  const now = Date.parse("2026-12-17T10:00:00Z");
  const appt = (startsIn: number, createdAgo: number) => ({ starts_at: new Date(now + startsIn * h).toISOString(), created_at: new Date(now - createdAgo * h).toISOString() });
  it("fires inside the window only", () => {
    expect(appointmentReminderDue(appt(23, 72), 24, now)).toBe(true);
    expect(appointmentReminderDue(appt(25, 72), 24, now)).toBe(false);
    expect(appointmentReminderDue(appt(-1, 72), 24, now)).toBe(false);
  });
  it("skips appointments booked inside the window", () => {
    expect(appointmentReminderDue(appt(5, 1), 24, now)).toBe(false);
  });
});
