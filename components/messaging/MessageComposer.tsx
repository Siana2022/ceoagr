"use client";

import { useActionState, useState, useTransition } from "react";
import { previewMessageTemplate, sendMessage } from "@/lib/modules/messaging/actions";
import { CHANNEL_LABELS, type Channel } from "@/lib/modules/messaging/types";

type Props = {
  contactId: string;
  caseId: string | null;
  email: string | null;
  phone: string | null;
  waNumber: string | null;
  ready: { email: boolean; whatsapp: boolean };
  templates: { id: string; name: string; channel: Channel }[];
  documents: { id: string; name: string }[];
};

const CHANNELS: Channel[] = ["email", "whatsapp", "portal", "phone", "note"];

export function MessageComposer({ contactId, caseId, email, phone, waNumber, ready, templates, documents }: Props) {
  const [channel, setChannel] = useState<Channel>("email");
  const [to, setTo] = useState(email ?? "");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [loading, startLoading] = useTransition();
  const [state, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof sendMessage>>, fd: FormData) => {
    const r = await sendMessage(prev, fd);
    if (r?.ok) {
      setSubject("");
      setBody("");
      setTemplateId("");
    }
    return r;
  }, undefined);

  const external = channel === "email" || channel === "whatsapp";
  const configured = !external || ready[channel as "email" | "whatsapp"];
  const options = templates.filter((t) => t.channel === channel);
  const outside =
    channel === "email"
      ? `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
      : `https://wa.me/${waNumber ?? ""}?text=${encodeURIComponent(body)}`;

  function pickChannel(c: Channel) {
    setChannel(c);
    setTemplateId("");
    setTo((c === "email" ? email : phone) ?? "");
  }

  function pickTemplate(id: string) {
    setTemplateId(id);
    if (!id) return;
    startLoading(async () => {
      const r = await previewMessageTemplate(id, contactId, caseId);
      if (r) {
        setSubject(r.subject);
        setBody(r.body);
      }
    });
  }

  return (
    <form action={action} className="card flex flex-col gap-4 p-5">
      <input type="hidden" name="contact_id" value={contactId} />
      <input type="hidden" name="case_id" value={caseId ?? ""} />
      <input type="hidden" name="channel" value={channel} />
      <div role="group" aria-label="Canal" className="flex flex-wrap gap-2">
        {CHANNELS.map((c) => (
          <button key={c} type="button" aria-pressed={c === channel} onClick={() => pickChannel(c)} className={`btn btn-sm ${c === channel ? "btn-primary" : "btn-secondary"}`}>
            {CHANNEL_LABELS[c]}
          </button>
        ))}
      </div>

      {options.length > 0 && (
        <label className="field max-w-sm">
          Plantilla
          <select name="template_id" value={templateId} onChange={(e) => pickTemplate(e.target.value)} className="input">
            <option value="">Sin plantilla</option>
            {options.map((t) => (<option key={t.id} value={t.id}>{t.name}</option>))}
          </select>
        </label>
      )}
      {external && (
        <label className="field max-w-sm">
          Para
          <input name="to" value={to} onChange={(e) => setTo(e.target.value)} type={channel === "email" ? "email" : "tel"} className="input" />
        </label>
      )}
      {channel === "email" && (
        <label className="field">Asunto<input name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} className="input" /></label>
      )}
      <label className="field">
        {channel === "phone" ? "¿Qué se habló?" : channel === "note" ? "Nota interna (el cliente no la ve)" : "Mensaje"}
        <textarea name="body" required rows={5} maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} aria-busy={loading} className="input" />
      </label>
      {channel === "email" && documents.length > 0 && (
        <details className="text-sm">
          <summary className="link cursor-pointer">Adjuntar documentos</summary>
          <div className="mt-2 flex max-h-48 flex-col gap-1 overflow-y-auto">
            {documents.map((d) => (
              <label key={d.id} className="flex items-center gap-2"><input type="checkbox" name="document_ids" value={d.id} /> {d.name}</label>
            ))}
          </div>
        </details>
      )}

      {state?.error && <p role="alert" className="alert-error">{state.error}</p>}
      {state?.ok && <p role="status" className="alert-ok">{state.ok}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || loading || !configured} className="btn btn-primary">
          {pending ? "Guardando…" : external ? "Enviar" : channel === "portal" ? "Publicar en el portal" : "Anotar"}
        </button>
        {external && !configured && (
          <>
            <span className="text-sm text-muted">El envío desde la aplicación aún no está configurado.</span>
            {(channel === "email" || waNumber) && (
              <a href={outside} target="_blank" rel="noreferrer" className="link text-sm">
                {channel === "email" ? "Abrir en mi correo" : "Abrir en WhatsApp"}
              </a>
            )}
          </>
        )}
      </div>
    </form>
  );
}
