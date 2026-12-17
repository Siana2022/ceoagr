import Link from "next/link";
import type { InvoiceRow } from "@/lib/modules/invoices/queries";
import { invoiceState, STATE_LABELS, type InvoiceState } from "@/lib/modules/invoices/types";
import { formatMoney } from "@/lib/modules/time/calc";
import { fmtDate, todayMadrid } from "@/lib/modules/format";

const STYLE: Record<InvoiceState, string> = {
  draft: "bg-slate-100 text-slate-700", rectifying: "bg-violet-100 text-violet-700", paid: "bg-emerald-100 text-emerald-700",
  partial: "bg-amber-100 text-amber-700", overdue: "bg-red-100 text-red-700", pending: "bg-sky-100 text-sky-700",
};

export function InvoiceBadge({ state }: { state: InvoiceState }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLE[state]}`}>{STATE_LABELS[state]}</span>;
}

const day = (d: string | null) => (d ? fmtDate(`${d}T12:00:00Z`) : "—");

export function InvoiceTable({ rows, empty = "No hay facturas." }: { rows: InvoiceRow[]; empty?: string }) {
  const today = todayMadrid();
  return (
    <div className="table-card">
      <table>
        <thead><tr><th>Número</th><th>Cliente</th><th>Fecha</th><th>Vencimiento</th><th className="text-right">Total</th><th className="text-right">Pendiente</th><th>Estado</th></tr></thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id}>
              <td><Link href={`/invoices/${i.id}`} className="link whitespace-nowrap">{i.number ?? "Borrador"}</Link></td>
              <td>{i.customer?.name ?? i.contact_name}</td>
              <td>{day(i.issue_date)}</td>
              <td>{i.kind === "rectifying" ? "—" : day(i.due_date)}</td>
              <td className="text-right tabular-nums">{formatMoney(i.total)}</td>
              <td className="text-right tabular-nums">{i.status === "issued" && i.kind === "standard" ? formatMoney(i.total - i.paid_amount) : "—"}</td>
              <td><InvoiceBadge state={invoiceState(i, today)} /></td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-muted">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
