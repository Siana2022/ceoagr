import { NextResponse } from "next/server";
import { getCurrentRole } from "@/lib/modules/session";
import { isStaffRole } from "@/lib/modules/nav";
import { listInvoices } from "@/lib/modules/invoices/queries";
import { csvCell } from "@/lib/modules/time/calc";
import { todayMadrid } from "@/lib/modules/format";

// Issued invoices of a year, for the accountant.
export async function GET(req: Request) {
  const role = await getCurrentRole();
  if (!role || !isStaffRole(role)) return new NextResponse("Forbidden", { status: 403 });
  const y = new URL(req.url).searchParams.get("year") ?? "";
  const year = /^20\d\d$/.test(y) ? Number(y) : Number(todayMadrid().slice(0, 4));
  const rows = await listInvoices({ year, issuedOnly: true, limit: 10000 });
  const eur = (n: number) => n.toFixed(2).replace(".", ",");
  const es = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
  const body = "﻿" + [
    ["Número", "Tipo", "Fecha", "Vencimiento", "Cliente", "NIF", "Base imponible", "IVA", "Retención IRPF", "Total", "Cobrado", "Pendiente"],
    ...rows.reverse().map((i) => {
      const standard = i.kind === "standard";
      return [
        i.number, standard ? "Ordinaria" : "Rectificativa", es(i.issue_date), standard ? es(i.due_date) : "", i.customer?.name, i.customer?.tax_id,
        eur(i.subtotal), eur(i.tax_total), eur(i.irpf_total), eur(i.total), standard ? eur(i.paid_amount) : "", standard ? eur(i.total - i.paid_amount) : "",
      ];
    }),
  ].map((r) => r.map(csvCell).join(";")).join("\r\n");
  return new NextResponse(body, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="facturas-${year}.csv"` },
  });
}
