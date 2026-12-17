"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { PortalState } from "@/lib/modules/portal/actions";

type Props = {
  action: (prev: PortalState, fd: FormData) => Promise<PortalState>;
  consent: string;
  defaultTaxId: string;
};

export function SignForm({ action, consent, defaultTaxId }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [signature, setSignature] = useState("");
  const [name, setName] = useState("");
  const [taxId, setTaxId] = useState(defaultTaxId);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    let drawing = false;
    g.lineWidth = 2.5;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.strokeStyle = "#0f172a";
    const at = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height] as const;
    };
    const down = (e: PointerEvent) => {
      drawing = true;
      c.setPointerCapture(e.pointerId);
      g.beginPath();
      g.moveTo(...at(e));
    };
    const move = (e: PointerEvent) => {
      if (!drawing) return;
      g.lineTo(...at(e));
      g.stroke();
    };
    const up = () => {
      if (drawing) setSignature(c.toDataURL("image/png"));
      drawing = false;
    };
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    return () => {
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointercancel", up);
    };
  }, []);

  function clear() {
    const c = canvas.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setSignature("");
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="signature" value={signature} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">Nombre y apellidos<input name="name" required minLength={3} maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="input" /></label>
        <label className="field">NIF / documento<input name="tax_id" required maxLength={20} value={taxId} onChange={(e) => setTaxId(e.target.value)} className="input" /></label>
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Dibuja tu firma con el dedo o el ratón</span>
        <canvas ref={canvas} width={600} height={200} aria-label="Zona para dibujar la firma" className="h-40 w-full max-w-xl touch-none rounded-xl border border-dashed border-slate-400 bg-white" />
        <button type="button" onClick={clear} className="link self-start">Borrar y repetir</button>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" required checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-1" /> {consent}
      </label>
      {state?.error && <p role="alert" className="alert-error">{state.error}</p>}
      <div><button type="submit" disabled={pending || !signature} className="btn btn-primary">{pending ? "Firmando…" : "Firmar documento"}</button></div>
    </form>
  );
}
