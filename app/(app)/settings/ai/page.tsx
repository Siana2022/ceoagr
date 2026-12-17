import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentRole } from "@/lib/modules/session";
import { isAdminRole } from "@/lib/modules/nav";
import { getOrgAiSettings } from "@/lib/modules/ai/queries";
import { saveAiSettings } from "@/lib/modules/ai/actions";
import { TestConnectionButton } from "@/components/ai/TestConnectionButton";

export default async function AiSettingsPage({ searchParams }: PageProps<"/settings/ai">) {
  const role = await getCurrentRole();
  if (!role || !isAdminRole(role)) redirect("/settings");
  const sp = await searchParams;
  const settings = await getOrgAiSettings();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/settings" className="link text-sm">← Ajustes</Link>
        <h1 className="page-title mt-1">Inteligencia artificial</h1>
        <p className="page-sub">
          Conecta un modelo de lenguaje propio (Ollama). Los datos solo se envían al servidor que indiques aquí, nunca a
          un proveedor de IA externo. Debe ser accesible por HTTPS desde internet y estar protegido: una dirección de
          vuestra red local no funciona desde la aplicación publicada.
        </p>
      </div>

      {sp.saved && <p role="status" className="alert-ok">Cambios guardados.</p>}
      {typeof sp.error === "string" && <p role="alert" className="alert-error">{sp.error}</p>}

      <form action={saveAiSettings} className="card flex max-w-xl flex-col gap-4 p-6">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="enabled" defaultChecked={settings.enabled} /> Activar «Resumir con IA» en expedientes y contactos
        </label>
        <label className="field">
          URL del servidor Ollama
          <input name="endpoint" defaultValue={settings.endpoint} placeholder="https://ia.vuestraempresa.com" className="input" />
        </label>
        <label className="field">
          Modelo
          <input name="model" defaultValue={settings.model} placeholder="qwen2.5-coder:7b" className="input" />
        </label>
        <TestConnectionButton endpointFieldName="endpoint" />
        <div>
          <button type="submit" className="btn btn-primary">Guardar</button>
        </div>
      </form>
    </div>
  );
}
