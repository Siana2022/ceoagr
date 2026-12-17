"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { enterPortal } from "@/lib/modules/portal/actions";

const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

// The token is read from the URL fragment and exchanged for a cookie on click.
export function EnterPortal() {
  const token = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (token === null) return <p className="text-sm text-muted">Cargando…</p>;
  if (!token) {
    return <p className="text-sm text-muted">Para entrar necesitas el enlace personal que te enviamos. Si ha caducado o no lo encuentras, pídenos uno nuevo.</p>;
  }
  return (
    <>
      <p className="text-sm text-muted">Aquí puedes consultar tus expedientes y documentos, firmar y escribirnos.</p>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <button type="button" disabled={pending} onClick={() => start(async () => setError((await enterPortal(token)).error))} className="btn btn-primary btn-block">
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </>
  );
}
