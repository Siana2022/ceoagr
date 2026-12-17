import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/modules/session";
import { isStaffRole } from "@/lib/modules/nav";
import { createInvoice } from "@/lib/modules/invoices/actions";
import { listInvoices } from "@/lib/modules/invoices/queries";
import { invoiceState, STATE_LABELS, type InvoiceState } from "@/lib/modules/invoices/types";
import { InvoiceTable } from "@/components/invoices/InvoiceTable";
import { formatMoney } from "@/lib/modules/time/calc";
import { todayMadrid } from "@/lib/modules/format";

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const role = await getCurrentRole();
  if (!role || !isStaffRole(role)) redirect("/");
  const sp = await searchParams;
  const today = todayMadrid();
  const thisYear = Number(today.slice(0, 4));
  const year = /^20\d\d$/.test(String(sp.year)) ? Number(sp.year) : thisYear;
  const state = Object.keys(STATE_LABELS).find((s) => s === sp.state) as InvoiceState | undefined;
  const supabase = await createClient();
  const [all, { data: contacts }] = await Promise.all([
    listInvoices({ year, limit: 2000 }),
    supabase.from("contacts").select("id, name").eq("archived", false).order("name").limit(1000),
  ]);
  const issued = all.filter((i) => i.status === "issued");
  const pending = issued.filter((i) => i.kind === "standard" && i.payment_status !== "paid");
  const sum = (rows: typeof all, f: (i: (typeof all)[number]) => number) => rows.reduce((s, i) => s + f(i), 0);
  const stats = [
    ["Facturado (base)", sum(issued, (i) => i.subtotal)],
    ["IVA repercutido", sum(issued, (i) => i.tax_total)],
    ["Pendiente de cobro", sum(pending, (i) => i.total - i.paid_amount)],
    ["Vencido", sum(pending.filter((i) => invoiceState(i, today) === "overdue"), (i) => i.total - i.paid_amount)],
  ] as const;
  const rows = state ? all.filter((i) => invoiceState(i, today) === state) : all;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Facturas</h1>
        <div className="flex gap-2">
          <a href={`/invoices/export?year=${year}`} className="btn btn-secondary btn-sm">Exportar {year} (CSV)</a>
          <Link href="/settings/invoicing" className="btn btn-secondary btn-sm">Ajustes</Link>
        </div>
      </div>
      {typeof sp.error === "string" && <p role="alert" className="alert-error">{sp.error}</p>}

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label} className="card p-4"><dt className="text-sm text-muted">{label}</dt><dd className="text-xl font-bold tabular-nums">{formatMoney(value)}</dd></div>
        ))}
      </dl>

      <form action={createInvoice} className="card flex flex-wrap items-end gap-3 p-4">
        <label className="field min-w-64 flex-1">Nueva factura para
          <select name="contact_id" required defaultValue="" className="input">
            <option value="" disabled>Elige un cliente</option>
            {(contacts ?? []).map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary">Crear borrador</button>
      </form>

      <form className="flex flex-wrap items-end gap-3">
        <label className="field">Año<select name="year" defaultValue={year} className="input">{[0, 1, 2, 3, 4].map((n) => (<option key={n}>{thisYear - n}</option>))}</select></label>
        <label className="field">Estado<select name="state" defaultValue={state ?? ""} className="input"><option value="">Todas</option>{Object.entries(STATE_LABELS).map(([k, v]) => (<option key={k} value={k}>{v}</option>))}</select></label>
        <button type="submit" className="btn btn-secondary">Filtrar</button>
      </form>
      <InvoiceTable rows={rows} />
    </div>
  );
}
