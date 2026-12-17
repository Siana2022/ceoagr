import { getCurrentRole } from "@/lib/modules/session";
import { isStaffRole } from "@/lib/modules/nav";
import { createInvoice } from "@/lib/modules/invoices/actions";
import { listInvoices } from "@/lib/modules/invoices/queries";
import { InvoiceTable } from "./InvoiceTable";

export async function InvoicesSection({ contactId, caseId }: { contactId: string; caseId?: string }) {
  const role = await getCurrentRole();
  if (!role || !isStaffRole(role)) return caseId ? null : <p className="text-sm text-muted">Solo los responsables pueden ver las facturas.</p>;
  const rows = await listInvoices(caseId ? { caseId } : { contactId });
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title">Facturas</h2>
        <form action={createInvoice}>
          <input type="hidden" name="contact_id" value={contactId} />
          {caseId && <input type="hidden" name="case_id" value={caseId} />}
          <button type="submit" className="btn btn-secondary btn-sm">Nueva factura</button>
        </form>
      </div>
      <InvoiceTable rows={rows} />
    </section>
  );
}
