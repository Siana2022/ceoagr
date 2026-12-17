import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCaseMinutes } from "@/lib/modules/time/queries";
import { formatHours } from "@/lib/modules/time/calc";

// Hours logged on every project of a contact.
export async function ContactTimeSection({ contactId }: { contactId: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from("cases").select("id, code, title, budget_hours").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(200);
  const cases = data ?? [];
  const minutes = cases.length ? await getCaseMinutes(cases.map((c) => c.id)) : new Map<string, number>();
  const total = [...minutes.values()].reduce((s, m) => s + m, 0);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="section-title">Tiempo dedicado: {formatHours(total)} h</h2>
      <div className="table-card">
        <table>
          <thead><tr><th>Expediente</th><th>Título</th><th className="text-right">Horas</th><th className="text-right">Presupuestadas</th></tr></thead>
          <tbody>
            {cases.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/cases/${c.id}`} className="link">{c.code}</Link></td>
                <td>{c.title}</td>
                <td className="text-right tabular-nums">{formatHours(minutes.get(c.id) ?? 0)}</td>
                <td className="text-right tabular-nums">{c.budget_hours ?? "—"}</td>
              </tr>
            ))}
            {cases.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-muted">Este contacto no tiene expedientes.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
