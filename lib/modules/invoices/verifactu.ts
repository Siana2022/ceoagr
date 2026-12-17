// VERI*FACTU. Every issued invoice already has its chained record (computed in
// the database, see issue_invoice). Still missing to go live: the XML envelope,
// the company's certificate and the AEAT web service. Until records are really
// sent, invoices must NOT carry the QR code or the "VERI*FACTU" mention.

export type AeatSubmitter = {
  submit(record: { invoiceId: string; hash: string; previousHash: string; timestamp: string }): Promise<{ accepted: boolean; csv?: string; error?: string }>;
};

// No implementation registered: invoicing works, nothing leaves for the AEAT.
export const aeatSubmitter: AeatSubmitter | null = null;

const QR_BASE = "https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR";

export function aeatQrUrl(i: { taxId: string; number: string; issueDate: string; total: number }) {
  const q = new URLSearchParams({
    nif: i.taxId, numserie: i.number, fecha: i.issueDate.split("-").reverse().join("-"), importe: i.total.toFixed(2),
  });
  return `${QR_BASE}?${q}`;
}
