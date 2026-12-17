import Link from "next/link";
import { cancelSignature } from "@/lib/modules/portal/staff-actions";
import { SIGNATURE_LABELS, type SignatureRow } from "@/lib/modules/signatures/queries";
import { fmtDate, fmtDateTime } from "@/lib/modules/format";

export function SignatureList({ rows, back, canWrite }: { rows: SignatureRow[]; back: string; canWrite: boolean }) {
  if (!rows.length) return null;
  return (
    <ul className="flex flex-col divide-y divide-slate-100 text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <span>
            <Link href={`/documents/${r.document_id}`} className="link">{r.document_name}</Link>
            <span className="block text-xs text-muted">
              {r.state === "signed"
                ? `Firmado por ${r.signer_name} (${r.signer_tax_id}) el ${fmtDateTime(r.signed_at)}`
                : `Enviado el ${fmtDate(r.created_at)} · plazo hasta el ${fmtDate(r.expires_at)}`}
              {r.decline_reason && r.state === "declined" ? ` · Motivo: ${r.decline_reason}` : ""}
            </span>
          </span>
          <span className="flex items-center gap-3">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.state === "signed" ? "bg-emerald-100 text-emerald-700" : r.state === "pending" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{SIGNATURE_LABELS[r.state]}</span>
            {r.signed_document_id && <Link href={`/documents/${r.signed_document_id}`} className="link">Ver firmado</Link>}
            {canWrite && r.status === "pending" && (
              <form action={cancelSignature.bind(null, r.id)}><input type="hidden" name="back" value={back} /><button type="submit" className="link-danger">Cancelar</button></form>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
