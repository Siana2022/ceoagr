"use client";

export default function AppError({ error }: { error: Error & { digest?: string } }) {
  return (
    <div className="card flex max-w-lg flex-col gap-3 p-6">
      <h1 className="section-title">Algo ha fallado</h1>
      <p className="text-sm text-muted">No se pudo cargar esta página. Tus datos guardados no se han perdido.</p>
      {error.digest && <p className="text-xs text-muted">Código para soporte: {error.digest}</p>}
      <div><button type="button" onClick={() => window.location.reload()} className="btn btn-primary">Reintentar</button></div>
    </div>
  );
}
