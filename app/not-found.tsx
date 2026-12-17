import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3 px-4 py-16 text-center">
      <h1 className="page-title">Página no encontrada</h1>
      <p className="text-sm text-muted">Puede que se haya borrado o que no tengas permiso para verla.</p>
      <Link href="/" className="link">Volver al inicio</Link>
    </main>
  );
}
