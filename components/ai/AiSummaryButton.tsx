"use client";

import { useState, useTransition } from "react";
import type { AiResult } from "@/lib/modules/ai/client";

export function AiSummaryButton({ run }: { run: () => Promise<AiResult<string>> }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  function go() {
    setResult(null);
    startTransition(async () => {
      const res = await run();
      setResult(res.ok ? { ok: true, message: res.value } : { ok: false, message: res.error });
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={go} disabled={pending} className="btn btn-secondary btn-sm w-fit">
        {pending ? "Resumiendo…" : "✨ Resumir con IA"}
      </button>
      {result && (
        <p role="status" className={result.ok ? "card p-3 text-sm" : "alert-error"}>
          {result.message}
        </p>
      )}
    </div>
  );
}
