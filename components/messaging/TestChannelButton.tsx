"use client";

import { useState, useTransition } from "react";
import { testChannel } from "@/lib/modules/messaging/actions";
import type { SendChannel } from "@/lib/modules/messaging/types";

export function TestChannelButton({ channel }: { channel: SendChannel }) {
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-2">
      <button type="button" disabled={pending} onClick={() => start(async () => setResult(await testChannel(channel)))} className="btn btn-secondary btn-sm">
        {pending ? "Probando…" : "Probar conexión"}
      </button>
      {result && <span role="status" className={`text-sm ${result.ok ? "text-emerald-700" : "text-danger"}`}>{result.message}</span>}
    </span>
  );
}
