import { describe, expect, it } from "vitest";
import { invoiceLineSchema, linesFromQuote, parseDecimal } from "@/lib/modules/invoices/schema";
import { csvCell } from "@/lib/modules/time/calc";
import { invoiceHtml } from "@/lib/modules/invoices/html";
import { aeatQrUrl } from "@/lib/modules/invoices/verifactu";
import { invoiceState, issueError, type Invoice } from "@/lib/modules/invoices/types";

describe("amounts", () => {
  it("exports negatives as numbers but still neutralizes formulas", () => {
    expect(csvCell("-210,00")).toBe("-210,00");
    expect(csvCell("-1+cmd|x")).toBe("'-1+cmd|x");
    expect(csvCell("=A1")).toBe("'=A1");
  });
  it("parses Spanish and plain decimals", () => {
    expect(parseDecimal("1.234,50")).toBe(1234.5);
    expect(parseDecimal("1234.50")).toBe(1234.5);
    expect(parseDecimal(" 12,5 €")).toBe(12.5);
    expect(parseDecimal("")).toBeNaN();
    expect(parseDecimal("abc")).toBeNaN();
  });
  it("only accepts Spanish VAT rates", () => {
    const line = { description: "x", quantity: "1", unit_price: "10", tax_rate: "21" };
    expect(invoiceLineSchema.safeParse(line).success).toBe(true);
    expect(invoiceLineSchema.safeParse({ ...line, tax_rate: "18" }).success).toBe(false);
    expect(invoiceLineSchema.safeParse({ ...line, unit_price: "" }).success).toBe(false);
  });
  it("bills a whole quote or a share of it", () => {
    const q = { number: "P1", title: "Nave", tax_rate: 21, subtotal: 999.99, lines: [{ description: "a", quantity: 1, unit_price: 999.99 }] };
    expect(linesFromQuote(q, 100)).toEqual([{ description: "a", quantity: 1, unit_price: 999.99, tax_rate: 21, position: 0 }]);
    expect(linesFromQuote(q, 33.3)[0]).toMatchObject({ unit_price: 333, description: "33,3 % del presupuesto P1: Nave" });
  });
});

const base: Invoice = {
  id: "1", org_id: "o", contact_id: "c", case_id: null, quote_id: null, kind: "standard", aeat_type: "F1", rectifies_id: null, rectify_reason: null,
  status: "issued", number: "F2026-0001", issue_date: "2026-12-17", operation_date: null, due_date: "2027-01-16", notes: null, tax_note: null,
  irpf_rate: 15, subtotal: 100, tax_total: 21, irpf_total: 15, total: 106, tax_breakdown: [{ rate: 21, base: 100, tax: 21 }], paid_amount: 0, payment_status: "pending",
  issuer: { name: "AGR", tax_id: "B1", address: "C/ 1" }, customer: { name: "Cli <b>", tax_id: "B2", address: { street: "C/ 2", city: "Valencia" } },
  payment_info: "ES00", footer: null, record_hash: "X", document_id: null,
};

describe("invoice", () => {
  it("derives the collection state", () => {
    expect(invoiceState(base, "2026-12-20")).toBe("pending");
    expect(invoiceState(base, "2027-01-17")).toBe("overdue");
    expect(invoiceState({ ...base, payment_status: "paid" }, "2027-01-17")).toBe("paid");
    expect(invoiceState({ ...base, status: "draft" }, "2027-01-17")).toBe("draft");
  });
  it("prints the mandatory data and escapes it", () => {
    const html = invoiceHtml(base, [{ id: "l", description: "Proyecto", quantity: 1, unit_price: 100, tax_rate: 21, amount: 100 }], null);
    for (const s of ["F2026-0001", "17/12/2026", "NIF: B1", "NIF: B2", "C/ 2, Valencia", "106,00", "Retención IRPF 15 %", "ES00"]) expect(html).toContain(s);
    expect(html).toContain("Cli &lt;b&gt;");
    expect(html).not.toMatch(/VERI\*FACTU/i);
  });
  it("references the original in a rectifying invoice", () => {
    const html = invoiceHtml({ ...base, kind: "rectifying", rectify_reason: "Error" }, [], { number: "F2026-0001", issue_date: "2026-12-17" });
    expect(html).toContain("Rectifica la factura F2026-0001 de 17/12/2026. Motivo: Error");
  });
  it("builds the AEAT QR address and translates database errors", () => {
    expect(aeatQrUrl({ taxId: "89890001K", number: "12345678&G33", issueDate: "2024-01-01", total: 241.4 }))
      .toBe("https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR?nif=89890001K&numserie=12345678%26G33&fecha=01-01-2024&importe=241.40");
    expect(issueError("customer_data_missing")).toContain("NIF");
    expect(issueError("otro")).toBe("No se pudo completar la operación.");
  });
});
