"use client";

import { useRef, useState, useTransition } from "react";
import { testAiConnection } from "@/lib/modules/ai/actions";

export function TestConnectionButton({ endpointFieldName }: { endpointFieldName: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const ref = useRef<HTMLButtonElement>(null);

  function run() {
    const form = ref.current?.closest("form");
    const endpoint = (form?.elements.namedItem(endpointFieldName) as HTMLInputElement | null)?.value ?? "";
    setResult(null);
    startTransition(async () => {
      const res = await testAiConnection(endpoint);
      if (res.ok) {
        setResult({
          ok: true,
          message: res.value.length ? `Conectado. Modelos instalados: ${res.value.join(", ")}` : "Conectado, pero no hay modelos instalados.",
        });
      } else {
        setResult({ ok: false, message: res.error });
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <button ref={ref} type="button" onClick={run} disabled={pending} className="btn btn-secondary btn-sm w-fit">
        {pending ? "Probando…" : "Probar conexión"}
      </button>
      {result && <p role="status" className={result.ok ? "alert-ok" : "alert-error"}>{result.message}</p>}
    </div>
  );
}
