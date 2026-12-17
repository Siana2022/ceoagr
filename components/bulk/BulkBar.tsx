"use client";

import { useEffect, useState } from "react";

// Wraps the actions for the rows ticked in a table. Rows are plain checkboxes
// with form={formId} and name="ids", so the form works without extra state.
export function BulkBar({ formId, action, back, children }: {
  formId: string;
  action: (fd: FormData) => Promise<void>;
  back: string;
  children: React.ReactNode;
}) {
  const [count, setCount] = useState(0);
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[name="ids"][form="${formId}"]`)];

  useEffect(() => {
    const update = () => setCount(document.querySelectorAll(`input[name="ids"][form="${formId}"]:checked`).length);
    // Boxes may have been ticked before the page became interactive.
    const t = setTimeout(update);
    document.addEventListener("change", update);
    return () => {
      clearTimeout(t);
      document.removeEventListener("change", update);
    };
  }, [formId]);

  function all(checked: boolean) {
    for (const b of boxes()) b.checked = checked;
    setCount(checked ? boxes().length : 0);
  }

  return (
    <form id={formId} action={action} className="flex flex-wrap items-center gap-3 text-sm">
      <input type="hidden" name="back" value={back} />
      <button type="button" onClick={() => all(count === 0)} className="link">{count === 0 ? "Seleccionar todo" : "Quitar selección"}</button>
      {count > 0 && <><span aria-live="polite">{count} seleccionado{count === 1 ? "" : "s"}</span>{children}</>}
    </form>
  );
}
