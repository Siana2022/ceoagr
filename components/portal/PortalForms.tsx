"use client";

import { useActionState, useRef, useState } from "react";
import { useHydrated } from "@/components/use-hydrated";
import { finishPortalUpload, sendPortalMessage, startPortalUpload, type PortalState } from "@/lib/modules/portal/actions";

export function PortalMessageForm() {
  const [state, action, pending] = useActionState(sendPortalMessage, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="field">Escríbenos<textarea name="body" required rows={3} maxLength={5000} className="input" /></label>
      <Result state={state} />
      <div><button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Enviando…" : "Enviar mensaje"}</button></div>
    </form>
  );
}

export function PortalUploadForm() {
  const [state, setState] = useState<PortalState>();
  const ready = useHydrated();
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const file = new FormData(e.currentTarget).get("file");
    if (!(file instanceof File) || !file.size) return;
    setBusy(true);
    setState(undefined);
    try {
      const start = await startPortalUpload(file.name, file.size);
      if ("error" in start) return setState(start);
      const res = await fetch(start.url, { method: "PUT", body: file, headers: { "Content-Type": file.type || "application/octet-stream" } });
      if (!res.ok) return setState({ error: "No se pudo subir el archivo." });
      const r = await finishPortalUpload(start.path, file.name);
      setState(r);
      if (r?.ok) ref.current?.reset();
    } catch {
      setState({ error: "Se ha perdido la conexión. Inténtalo de nuevo." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={ref} onSubmit={submit} className="flex flex-col gap-3">
      <label className="field">Envíanos un documento (máx. 20 MB)<input name="file" type="file" required className="text-sm" /></label>
      <Result state={state} />
      <div><button type="submit" disabled={busy || !ready} className="btn btn-secondary">{busy ? "Subiendo…" : "Subir documento"}</button></div>
    </form>
  );
}

function Result({ state }: { state: PortalState }) {
  if (state?.error) return <p role="alert" className="alert-error">{state.error}</p>;
  if (state?.ok) return <p role="status" className="alert-ok">{state.ok}</p>;
  return null;
}
