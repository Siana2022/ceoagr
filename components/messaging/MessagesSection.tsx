import { channelStates, listMessages, listMessageTemplates } from "@/lib/modules/messaging/queries";
import { normalizePhone } from "@/lib/modules/messaging/text";
import { CHANNEL_LABELS, STATUS_LABELS } from "@/lib/modules/messaging/types";
import { listDocuments } from "@/lib/modules/documents/queries";
import { fmtDateTime } from "@/lib/modules/format";
import { MessageComposer } from "./MessageComposer";

type Props = {
  contact: { id: string; email: string | null; phone: string | null; mobile: string | null };
  caseId?: string;
  canWrite: boolean;
};

// Conversation with a client: every channel in one timeline, plus the composer.
export async function MessagesSection({ contact, caseId, canWrite }: Props) {
  const [{ rows, names }, templates, docs] = await Promise.all([
    listMessages(caseId ? { caseId } : { contactId: contact.id }),
    canWrite ? listMessageTemplates() : Promise.resolve([]),
    canWrite ? listDocuments(caseId ? { caseId, limit: 50 } : { contactId: contact.id, limit: 50 }) : Promise.resolve({ rows: [] }),
  ]);
  const states = channelStates();
  const phone = contact.mobile ?? contact.phone;

  return (
    <section className="flex flex-col gap-4">
      <h2 className="section-title">Comunicaciones</h2>
      {canWrite && (
        <MessageComposer
          contactId={contact.id}
          caseId={caseId ?? null}
          email={contact.email}
          phone={phone}
          waNumber={normalizePhone(phone)}
          ready={{ email: states.email.ready, whatsapp: states.whatsapp.ready }}
          templates={templates.map((t) => ({ id: t.id, name: t.name, channel: t.channel }))}
          documents={docs.rows.map((d) => ({ id: d.id, name: d.name }))}
        />
      )}
      <ul className="flex flex-col gap-3">
        {rows.map((m) => (
          <li key={m.id} className={`card p-4 text-sm ${m.direction === "in" ? "border-l-4 border-l-accent" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>
                <strong>{CHANNEL_LABELS[m.channel]}</strong>
                {m.direction === "in" ? ` de ${m.from_address ?? "el cliente"}` : m.to_address ? ` a ${m.to_address}` : ""}
                {m.direction === "out" && ` · ${(m.created_by && names.get(m.created_by)) || "Automático"}`}
              </span>
              <span>
                {fmtDateTime(m.created_at)} · <span className={m.status === "failed" ? "font-semibold text-danger" : ""}>{STATUS_LABELS[m.status]}</span>
              </span>
            </div>
            {m.subject && <p className="mt-2 font-semibold">{m.subject}</p>}
            <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
            {m.document_ids.length > 0 && <p className="mt-2 text-xs text-muted">{m.document_ids.length} adjunto(s)</p>}
            {m.error && <p className="mt-2 text-xs text-danger">{m.error}</p>}
          </li>
        ))}
        {rows.length === 0 && <li className="text-sm text-muted">Todavía no hay comunicaciones.</li>}
      </ul>
    </section>
  );
}
