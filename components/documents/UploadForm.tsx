"use client";

import { useState, useTransition } from "react";
import { useHydrated } from "@/components/use-hydrated";
import { inputClass } from "@/components/form-styles";
import { finishUpload, startUpload } from "@/lib/modules/documents/actions";

type Props = {
  caseId?: string;
  contactId?: string;
  // Uploads a new version of this document.
  parentId?: string;
  back?: string;
  withTags?: boolean;
  label?: string;
};

export function UploadForm({ caseId, contactId, parentId, back, withTags = true, label = "Subir" }: Props) {
  const [error, setError] = useState<string>();
  const ready = useHydrated();
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) return setError("Selecciona un archivo");
    setError(undefined);
    start(async () => {
      const s = await startUpload(file.name, file.size);
      if ("error" in s) return setError(s.error);
      const type = file.type || "application/octet-stream";
      const sent = await fetch(s.url, { method: "PUT", body: file, headers: { "Content-Type": type } }).then((r) => r.ok, () => false);
      if (!sent) return setError("No se pudo subir el archivo. Comprueba la conexión e inténtalo de nuevo.");
      const r = await finishUpload({ path: s.path, name: file.name, type, size: file.size }, { caseId, contactId, parentId }, String(fd.get("tags") ?? ""), back ?? null);
      if (r?.error) setError(r.error);
      else form.reset();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <label className="field">
        Archivo (máx. 20 MB)
        <input name="file" type="file" required className="text-sm" />
      </label>
      {withTags && (
        <label className="field">
          Etiquetas
          <input name="tags" placeholder="contrato, plano" className={`${inputClass} h-10 w-48`} />
        </label>
      )}
      <button type="submit" disabled={pending || !ready} className="btn btn-secondary">{pending ? "Subiendo…" : label}</button>
      {error && <p role="alert" className="alert-error w-full">{error}</p>}
    </form>
  );
}
