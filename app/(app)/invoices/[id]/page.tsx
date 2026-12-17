import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentRole } from "@/lib/modules/session";
import { isAdminRole, isStaffRole } from "@/lib/modules/nav";
import {
  addPayment, createInvoicePdf, deleteDraftInvoice, deleteInvoiceLine, deletePayment, issueInvoice, rectifyInvoice, saveInvoiceLine, sendInvoice, updateInvoice,
} from "@/lib/modules/invoices/actions";
import { getInvoice } from "@/lib/modules/invoices/queries";
import { invoiceState, METHOD_LABELS, RECTIFY_TYPES, TAX_RATES, type InvoiceLine } from "@/lib/modules/invoices/types";
import { InvoiceBadge } from "@/components/invoices/InvoiceTable";
import { formatMoney } from "@/lib/modules/time/calc";
import { fmtDate, todayMadrid } from "@/lib/modules/format";

const day = (d: string | null) => (d ? fmtDate(`${d}T12:00:00Z`) : "—");

function LineFields({ line }: { line?: InvoiceLine }) {
  const n = (v: number | undefined, d: string) => (v === undefined ? d : String(v).replace(".", ","));
  return (
    <>
      <input name="description" required maxLength={2000} defaultValue={line?.description} aria-label="Concepto" placeholder="Concepto" className="input h-9 min-w-48 flex-1" />
      <input name="quantity" required defaultValue={n(line?.quantity, "1")} inputMode="decimal" aria-label="Cantidad" className="input h-9 w-20" />
      <input name="unit_price" required defaultValue={n(line?.unit_price, "")} inputMode="decimal" aria-label="Precio" placeholder="Precio" className="input h-9 w-28" />
      <select name="tax_rate" defaultValue={line?.tax_rate ?? 21} aria-label="IVA" className="input h-9 w-28">{TAX_RATES.map((t) => (<option key={t} value={t}>IVA {t} %</option>))}</select>
    </>
  );
}

export default async function InvoicePage({ params, searchParams }: PageProps<"/invoices/[id]">) {
  const [{ id }, sp, role] = await Promise.all([params, searchParams, getCurrentRole()]);
  if (!role || !isStaffRole(role)) redirect("/");
  if (!z.uuid().safeParse(id).success) notFound();
  const found = await getInvoice(id);
  if (!found) notFound();
  const { invoice: i, contact, kase, lines, payments, original, rectifications } = found;
  const admin = isAdminRole(role);
  const draft = i.status === "draft";
  const today = todayMadrid();
  const due = Math.round((i.total - i.paid_amount) * 100) / 100;

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/invoices" className="link text-sm">← Facturas</Link>
          <h1 className="page-title mt-1">{draft ? `Borrador de factura${i.kind === "rectifying" ? " rectificativa" : ""}` : `${i.kind === "rectifying" ? "Rectificativa" : "Factura"} ${i.number}`}</h1>
          <p className="page-sub">
            {contact && <Link href={`/contacts/${contact.id}`} className="link">{i.customer?.name ?? contact.name}</Link>}
            {kase && <> · <Link href={`/cases/${kase.id}`} className="link">{kase.code}</Link></>}
            {!draft && ` · emitida el ${day(i.issue_date)}`}
            {original && <> · rectifica <Link href={`/invoices/${original.id}`} className="link">{original.number}</Link></>}
          </p>
        </div>
        <InvoiceBadge state={invoiceState(i, today)} />
      </div>

      {sp.saved && <p role="status" className="alert-ok">Cambios guardados.</p>}
      {sp.issued && <p role="status" className="alert-ok">Factura emitida. Ya no se puede modificar.</p>}
      {sp.sent && <p role="status" className="alert-ok">Factura enviada por email y compartida en el portal del cliente.</p>}
      {typeof sp.error === "string" && <p role="alert" className="alert-error">{sp.error}</p>}

      {!draft && (
        <div className="flex flex-wrap gap-2">
          {i.document_id ? (
            <Link href={`/documents/${i.document_id}`} className="btn btn-secondary btn-sm">Ver PDF</Link>
          ) : (
            <form action={createInvoicePdf.bind(null, id)}><button type="submit" className="btn btn-secondary btn-sm">Generar PDF</button></form>
          )}
          <form action={sendInvoice.bind(null, id)}><button type="submit" className="btn btn-primary btn-sm">Enviar al cliente</button></form>
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="section-title">Líneas</h2>
        <ul className="card flex flex-col divide-y divide-slate-100 text-sm">
          {lines.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 p-3">
              {draft ? (
                <>
                  <form id={`l-${l.id}`} action={saveInvoiceLine.bind(null, id, l.id)} className="flex min-w-0 flex-1 flex-wrap gap-2"><LineFields line={l} /></form>
                  <span className="w-28 text-right tabular-nums">{formatMoney(l.amount)}</span>
                  <button type="submit" form={`l-${l.id}`} className="link">Guardar</button>
                  <form action={deleteInvoiceLine.bind(null, id, l.id)}><button type="submit" className="link-danger">Quitar</button></form>
                </>
              ) : (
                <>
                  <span className="min-w-48 flex-1 whitespace-pre-wrap">{l.description}</span>
                  <span className="text-muted">{String(l.quantity).replace(".", ",")} × {formatMoney(l.unit_price)} · IVA {l.tax_rate} %</span>
                  <span className="w-28 text-right tabular-nums">{formatMoney(l.amount)}</span>
                </>
              )}
            </li>
          ))}
          {lines.length === 0 && <li className="p-6 text-center text-muted">Añade la primera línea.</li>}
        </ul>
        {draft && (
          <form key={lines.length} action={saveInvoiceLine.bind(null, id, null)} className="card flex flex-wrap items-center gap-2 p-3">
            <input type="hidden" name="position" value={lines.length} />
            <LineFields />
            <button type="submit" className="btn btn-secondary btn-sm">Añadir línea</button>
          </form>
        )}
        <dl className="ml-auto w-full max-w-sm text-sm">
          <div className="flex justify-between py-1"><dt className="text-muted">Base imponible</dt><dd className="tabular-nums">{formatMoney(i.subtotal)}</dd></div>
          {i.tax_breakdown.map((t) => (
            <div key={t.rate} className="flex justify-between py-1"><dt className="text-muted">IVA {t.rate} % sobre {formatMoney(t.base)}</dt><dd className="tabular-nums">{formatMoney(t.tax)}</dd></div>
          ))}
          {i.irpf_rate > 0 && <div className="flex justify-between py-1"><dt className="text-muted">Retención IRPF {String(i.irpf_rate).replace(".", ",")} %</dt><dd className="tabular-nums">{formatMoney(-i.irpf_total)}</dd></div>}
          <div className="flex justify-between border-t border-slate-300 py-2 text-base font-bold"><dt>Total</dt><dd className="tabular-nums">{formatMoney(i.total)}</dd></div>
        </dl>
      </section>

      {draft ? (
        <>
          <section className="card flex flex-col gap-4 p-6">
            <h2 className="section-title">Datos de la factura</h2>
            <form action={updateInvoice.bind(null, id)} className="grid gap-4 sm:grid-cols-3">
              <label className="field">Fecha de la operación<input name="operation_date" type="date" max={today} defaultValue={i.operation_date ?? ""} className="input" /></label>
              <label className="field">Vencimiento<input name="due_date" type="date" defaultValue={i.due_date ?? ""} className="input" /></label>
              <label className="field">Retención IRPF (%)<input name="irpf_rate" inputMode="decimal" defaultValue={String(i.irpf_rate).replace(".", ",")} className="input" /></label>
              {i.kind === "rectifying" && <label className="field sm:col-span-3">Motivo de la rectificación<input name="rectify_reason" required maxLength={500} defaultValue={i.rectify_reason ?? ""} className="input" /></label>}
              <label className="field sm:col-span-3">Motivo legal si hay líneas sin IVA<input name="tax_note" maxLength={500} defaultValue={i.tax_note ?? ""} placeholder="Ej.: Inversión del sujeto pasivo, art. 84.Uno.2.º LIVA" className="input" /></label>
              <label className="field sm:col-span-3">Notas para el cliente<textarea name="notes" rows={2} maxLength={4000} defaultValue={i.notes ?? ""} className="input" /></label>
              <div><button type="submit" className="btn btn-secondary">Guardar datos</button></div>
            </form>
          </section>
          <section className="card flex flex-wrap items-center justify-between gap-4 p-6">
            <p className="max-w-lg text-sm text-muted">Al emitirla recibe número y fecha de hoy y <strong>ya no se puede cambiar ni borrar</strong>: cualquier corrección se hace con una rectificativa.</p>
            <div className="flex gap-3">
              <form action={deleteDraftInvoice.bind(null, id)}><button type="submit" className="btn btn-secondary">Borrar borrador</button></form>
              {admin && <form action={issueInvoice.bind(null, id)}><button type="submit" className="btn btn-primary">Emitir factura</button></form>}
            </div>
          </section>
        </>
      ) : i.kind === "standard" ? (
        <>
          <section className="card flex flex-col gap-4 p-6">
            <h2 className="section-title">Cobros</h2>
            <p className="text-sm">Vence el {day(i.due_date)} · {due < 0 ? <strong>A devolver al cliente: {formatMoney(-due)}</strong> : <>Pendiente: <strong>{formatMoney(due)}</strong></>}</p>
            <ul className="flex flex-col divide-y divide-slate-100 text-sm">
              {payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-3 py-2">
                  <span>{day(p.paid_on)} · {METHOD_LABELS[p.method]}{p.note ? ` · ${p.note}` : ""}</span>
                  <span className="flex gap-3 tabular-nums">{formatMoney(p.amount)}{admin && <form action={deletePayment.bind(null, id, p.id)}><button type="submit" className="link-danger">Quitar</button></form>}</span>
                </li>
              ))}
              {rectifications.map((r) => (
                <li key={r.id} className="flex justify-between gap-3 py-2"><span>Rectificativa <Link href={`/invoices/${r.id}`} className="link">{r.number ?? "en borrador"}</Link></span><span className="tabular-nums">{formatMoney(r.total)}</span></li>
              ))}
            </ul>
            {due !== 0 && (
              <form key={payments.length} action={addPayment.bind(null, id)} className="flex flex-wrap items-end gap-3">
                <label className="field">Fecha<input name="paid_on" type="date" required defaultValue={today} className="input" /></label>
                <label className="field w-32">Importe (€)<input name="amount" required inputMode="decimal" defaultValue={due.toFixed(2).replace(".", ",")} className="input" /></label>
                <label className="field">Forma<select name="method" className="input">{Object.entries(METHOD_LABELS).map(([k, v]) => (<option key={k} value={k}>{v}</option>))}</select></label>
                <label className="field flex-1">Nota<input name="note" maxLength={500} className="input" /></label>
                <button type="submit" className="btn btn-primary">{due < 0 ? "Registrar devolución" : "Registrar cobro"}</button>
              </form>
            )}
          </section>
          <details className="card p-6 text-sm">
            <summary className="link cursor-pointer">Corregir o anular esta factura</summary>
            <form action={rectifyInvoice.bind(null, id)} className="mt-4 flex flex-col gap-3">
              <p className="text-muted">Crea una rectificativa en borrador con los importes en negativo. Si solo corriges una parte, cambia las líneas antes de emitirla.</p>
              <label className="field">Causa<select name="type" className="input">{RECTIFY_TYPES.map((t) => (<option key={t.value} value={t.value}>{t.label}</option>))}</select></label>
              <label className="field">Motivo<input name="reason" required maxLength={500} className="input" /></label>
              <div><button type="submit" className="btn btn-secondary">Crear rectificativa</button></div>
            </form>
          </details>
        </>
      ) : null}
      {i.record_hash && <p className="break-all text-xs text-muted">Huella del registro: {i.record_hash}</p>}
    </div>
  );
}
