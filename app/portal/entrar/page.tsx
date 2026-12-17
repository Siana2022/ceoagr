import { EnterPortal } from "@/components/portal/EnterPortal";

export default function EnterPortalPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="card flex flex-col gap-4 p-8 text-center">
        <h1 className="text-xl font-bold">Portal de clientes</h1>
        <EnterPortal />
      </div>
    </main>
  );
}
