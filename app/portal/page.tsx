import Link from "next/link";
import { Suspense } from "react";
import { requirePortal } from "@/lib/modules/portal/session";
import { loadPortalHome } from "@/lib/modules/portal/queries";
import { formatBytes } from "@/lib/modules/documents/types";
import { fmtDate, fmtDateTime } from "@/lib/modules/format";
import { PortalHeader } from "@/components/portal/PortalHeader";
import { PortalMessageForm, PortalUploadForm } from "@/components/portal/PortalForms";

async function PortalHome({ searchParams }: Pick<PageProps<"/portal">, "searchParams">) {
  const [session, sp] = [await requirePortal(), await searchParams];
  const d = await loadPortalHome(session);

  return (
    <>
      <PortalHeader session={session} />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
        {sp.firmado && <p role="status" className="alert-ok">Documento firmado. Tienes tu copia en «Documentos».</p>}
        {sp.rechazado && <p role="status" className="alert-ok">Hemos avisado de que no quieres firmar el documento.</p>}

        {d.signatures.length > 0 && (
          <section className="card flex flex-col gap-3 border-l-4 p-6" style={{ borderLeftColor: session.org.color }}>
            <h2 className="section-title">Pendiente de tu firma</h2>
            <ul className="flex flex-col divide-y divide-slate-100">
              {d.signatures.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span>{r.document_name}<span className="block text-xs text-muted">Hasta el {fmtDate(r.expires_at)}</span></span>
                  <Link href={`/portal/firmar/${r.id}`} className="btn btn-primary btn-sm">Revisar y firmar</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card flex flex-col gap-3 p-6">
          <h2 className="section-title">Tus expedientes</h2>
          <ul className="flex flex-col divide-y divide-slate-100 text-sm">
            {d.cases.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span><strong>{c.title}</strong><span className="block text-xs text-muted">{c.code}{c.due_at ? ` · previsto para el ${fmtDate(c.due_at)}` : ""}</span></span>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{c.status}</span>
              </li>
            ))}
            {d.cases.length === 0 && <li className="py-2 text-muted">No hay expedientes para mostrar.</li>}
          </ul>
        </section>

        {d.appointments.length > 0 && (
          <section className="card flex flex-col gap-3 p-6">
            <h2 className="section-title">Próximas citas</h2>
            <ul className="flex flex-col divide-y divide-slate-100 text-sm">
              {d.appointments.map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 py-3"><span>{fmtDateTime(a.starts_at)} · {a.resource}</span><span className="text-muted">{a.confirmed ? "Confirmada" : "Pendiente de confirmar"}</span></li>
              ))}
            </ul>
          </section>
        )}

        <section className="card flex flex-col gap-4 p-6">
          <h2 className="section-title">Documentos</h2>
          <ul className="flex flex-col divide-y divide-slate-100 text-sm">
            {d.documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span>{doc.name}<span className="block text-xs text-muted">{fmtDate(doc.created_at)} · {formatBytes(doc.size_bytes)}</span></span>
                <a href={`/portal/documentos/${doc.id}?descargar=1`} className="link">Descargar</a>
              </li>
            ))}
            {d.documents.length === 0 && <li className="py-2 text-muted">Todavía no hay documentos.</li>}
          </ul>
          <PortalUploadForm />
        </section>

        <section className="card flex flex-col gap-4 p-6">
          <h2 className="section-title">Mensajes</h2>
          <PortalMessageForm />
          <ul className="flex flex-col gap-3 text-sm">
            {d.messages.map((m) => (
              <li key={m.id} className={`max-w-[85%] rounded-xl p-3 ${m.direction === "in" ? "self-end bg-slate-100" : "self-start border border-line"}`}>
                <p className="text-xs text-muted">{m.direction === "in" ? "Tú" : session.org.name} · {fmtDateTime(m.created_at)}</p>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
              </li>
            ))}
          </ul>
        </section>

        {(session.org.phone || session.org.email) && (
          <p className="text-center text-sm text-muted">¿Necesitas ayuda? {[session.org.phone, session.org.email].filter(Boolean).join(" · ")}</p>
        )}
      </main>
    </>
  );
}

export default function PortalPage(props: PageProps<"/portal">) {
  return <Suspense fallback={null}><PortalHome searchParams={props.searchParams} /></Suspense>;
}
