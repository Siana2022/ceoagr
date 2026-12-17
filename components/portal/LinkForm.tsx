"use client";

import { useActionState, useState } from "react";
import type { LinkState } from "@/lib/modules/portal/staff-actions";

type Props = {
  action: (prev: LinkState, fd: FormData) => Promise<LinkState>;
  submitLabel: string;
  days: number;
  withMessage?: boolean;
  hint?: string;
  // Hides the fields but keeps showing the result, which would otherwise vanish
  // when the page refreshes after sending.
  closed?: boolean;
  templates?: { id: string; name: string }[];
};

// Shared by "create access link" and "send to sign": both end in a link that is shown only once.
export function LinkForm({ action, submitLabel, days, withMessage, hint, closed, templates }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [copied, setCopied] = useState(false);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      {!closed && hint && <p className="text-sm text-muted">{hint}</p>}
      {!closed && <div className="flex flex-wrap items-end gap-3">
        <label className="field">Válido (días)<input name="days" type="number" min={1} max={withMessage ? 90 : 365} defaultValue={days} className="input w-28" /></label>
        {templates && templates.length > 0 && (
          <label className="field">Plantilla<select name="template_id" className="input w-64">{templates.map((t) => (<option key={t.id} value={t.id}>{t.name}</option>))}</select></label>
        )}
        <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" name="email" defaultChecked /> Enviar el enlace por email</label>
      </div>}
      {!closed && withMessage && <label className="field max-w-xl">Mensaje para el cliente (opcional)<textarea name="message" rows={2} maxLength={2000} className="input" /></label>}
      {!closed && <div><button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Un momento…" : submitLabel}</button></div>}
      {state?.error && <p role="alert" className="alert-error">{state.error}</p>}
      {state?.info && <p role="status" className="alert-ok">{state.info}</p>}
      {state?.link && (
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-slate-50 p-4 text-sm">
          <p><strong>Enlace personal del cliente.</strong> Cópialo ahora: por seguridad no se puede volver a ver.</p>
          <input readOnly value={state.link} aria-label="Enlace del portal" onFocus={(e) => e.currentTarget.select()} className="input text-xs" />
          <button type="button" onClick={async () => { await navigator.clipboard.writeText(state.link!); setCopied(true); }} className="btn btn-secondary btn-sm self-start">{copied ? "Copiado" : "Copiar enlace"}</button>
        </div>
      )}
    </form>
  );
}
