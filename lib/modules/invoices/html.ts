import { addressLine } from "@/lib/modules/documents/context";
import { escapeHtml } from "@/lib/modules/documents/render";
import { fmtDate } from "@/lib/modules/format";
import type { Invoice, InvoiceLine } from "./types";

const eur = (n: number) => n.toLocaleString("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" } as Intl.NumberFormatOptions);
const num = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 2 });
const day = (d: string | null) => (d ? fmtDate(`${d}T12:00:00Z`) : "");
const h = escapeHtml;
const right = (s: string) => `<td style="text-align:right">${s}</td>`;

// Built only from the data frozen when the invoice was issued.
export function invoiceHtml(i: Invoice, lines: InvoiceLine[], original: { number: string | null; issue_date: string | null } | null) {
  const party = (title: string, p: { name: string; tax_id: string } | null, address: string) =>
    `<td><strong>${title}</strong><br>${h(p?.name ?? "")}<br>NIF: ${h(p?.tax_id ?? "")}<br>${h(address)}</td>`;
  const dates = [
    `Fecha de expedición: ${day(i.issue_date)}`,
    i.operation_date && i.operation_date !== i.issue_date ? `Fecha de la operación: ${day(i.operation_date)}` : "",
    i.kind === "standard" ? `Vencimiento: ${day(i.due_date)}` : "",
  ].filter(Boolean).join(" · ");
  const totals = [
    `<tr>${right("Base imponible")}${right(h(eur(i.subtotal)))}</tr>`,
    ...i.tax_breakdown.map((t) => `<tr>${right(`IVA ${num(t.rate)} % sobre ${h(eur(t.base))}`)}${right(h(eur(t.tax)))}</tr>`),
    i.irpf_rate ? `<tr>${right(`Retención IRPF ${num(i.irpf_rate)} %`)}${right(h(eur(-i.irpf_total)))}</tr>` : "",
    `<tr>${right("<strong>Total</strong>")}${right(`<strong>${h(eur(i.total))}</strong>`)}</tr>`,
  ].join("");
  const para = (s: string | null, label = "") => (s ? `<p>${label ? `<strong>${label}</strong> ` : ""}${h(s).replace(/\n/g, "<br>")}</p>` : "");

  return `<h1>${i.kind === "rectifying" ? "Factura rectificativa" : "Factura"} ${h(i.number ?? "")}</h1>
<p>${dates}</p>
${original ? `<p>Rectifica la factura ${h(original.number ?? "")} de ${day(original.issue_date)}. Motivo: ${h(i.rectify_reason ?? "")}</p>` : ""}
<table data-widths="*,*"><tbody><tr>${party("Emisor", i.issuer, i.issuer?.address ?? "")}${party("Cliente", i.customer, addressLine(i.customer?.address))}</tr></tbody></table>
<p></p>
<table data-widths="*,45,75,40,80"><thead><tr><th>Concepto</th><th style="text-align:right">Cant.</th><th style="text-align:right">Precio</th><th style="text-align:right">IVA</th><th style="text-align:right">Importe</th></tr></thead><tbody>${lines
    .map((l) => `<tr><td>${h(l.description).replace(/\n/g, "<br>")}</td>${right(num(l.quantity))}${right(h(eur(l.unit_price)))}${right(`${num(l.tax_rate)} %`)}${right(h(eur(l.amount)))}</tr>`)
    .join("")}</tbody></table>
<p></p>
<table data-widths="*,100" data-width="300" data-borders="totals"><tbody>${totals}</tbody></table>
${para(i.tax_note)}${i.kind === "standard" ? para(i.payment_info, "Forma de pago: transferencia a la cuenta") : ""}${para(i.notes)}${para(i.footer)}`;
}
