import Link from "next/link";
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIpFrom } from "@/lib/modules/booking/schema";
import { fmtDate, nowMs } from "@/lib/modules/format";
import { requirePortal } from "@/lib/modules/portal/session";
import { listPortalSignatures } from "@/lib/modules/portal/queries";
import { declineDocument, signDocument } from "@/lib/modules/portal/actions";
import { recordView } from "@/lib/modules/signatures/sign";
import { CONSENT_TEXT } from "@/lib/modules/signatures/schema";
import { PortalHeader } from "@/components/portal/PortalHeader";
import { SignForm } from "@/components/portal/SignForm";

async function SignContent({ params }: Pick<PageProps<"/portal/firmar/[id]">, "params">) {
  const session = await requirePortal();
  const { id } = await params;
  const request = (await listPortalSignatures(session)).find((r) => r.id === id);
  if (!request || request.status !== "pending" || Date.parse(request.expires_at) <= nowMs()) redirect("/portal");
  const h = await headers();
  await recordView(session, request.id, { ip: clientIpFrom(h), userAgent: (h.get("user-agent") ?? "").slice(0, 400) });
  const file = `/portal/documentos/${request.document_id}`;

  return (
    <>
      <PortalHeader session={session} />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
        <div>
          <Link href="/portal" className="link text-sm">← Volver</Link>
          <h1 className="page-title mt-1">{request.document_name}</h1>
          <p className="page-sub">Puedes firmarlo hasta el {fmtDate(request.expires_at)}.</p>
        </div>
        {request.message && <p className="card whitespace-pre-wrap p-4 text-sm">{request.message}</p>}
        <iframe src={file} title={request.document_name} className="h-[32rem] w-full rounded-xl border border-line bg-white" />
        <p className="text-sm">¿No lo ves bien? <a href={`${file}?descargar=1`} className="link">Descárgalo</a> y léelo antes de firmar.</p>
        <section className="card p-6">
          <SignForm action={signDocument.bind(null, request.id)} consent={CONSENT_TEXT} defaultTaxId={session.contact.tax_id ?? ""} />
        </section>
        <details className="card p-6 text-sm">
          <summary className="link-danger cursor-pointer">No quiero firmarlo</summary>
          <form action={declineDocument.bind(null, request.id)} className="mt-4 flex flex-col gap-3">
            <label className="field">Motivo (opcional)<textarea name="reason" rows={2} maxLength={1000} className="input" /></label>
            <div><button type="submit" className="btn btn-secondary">Rechazar el documento</button></div>
          </form>
        </details>
      </main>
    </>
  );
}

export default function SignPage(props: PageProps<"/portal/firmar/[id]">) {
  return <Suspense fallback={null}><SignContent params={props.params} /></Suspense>;
}
