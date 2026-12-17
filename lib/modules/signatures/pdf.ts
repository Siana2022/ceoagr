import "server-only";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { escapeHtml } from "@/lib/modules/documents/render";
import { renderPdf, type PdfBranding } from "@/lib/modules/pdf/engine";

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export type Evidence = {
  requestId: string;
  documentName: string;
  documentSha256: string;
  signerName: string;
  signerTaxId: string;
  signedAt: Date;
  ip: string;
  userAgent: string;
  consent: string;
  signaturePng: string; // data URL
};

// Encrypted or damaged files are rejected before asking anyone to sign them.
export async function isSignablePdf(bytes: Uint8Array) {
  try {
    return (await PDFDocument.load(bytes)).getPageCount() > 0;
  } catch {
    return false;
  }
}

// The original pages, untouched, followed by a page with the signature and its evidence.
export async function buildSignedPdf(original: Uint8Array, e: Evidence, branding: PdfBranding): Promise<Uint8Array> {
  const when = e.signedAt.toLocaleString("es-ES", { timeZone: "Europe/Madrid", dateStyle: "long", timeStyle: "long" });
  const rows: [string, string][] = [
    ["Documento", e.documentName],
    ["Firmante", e.signerName],
    ["NIF / documento", e.signerTaxId],
    ["Fecha y hora", `${when} (${e.signedAt.toISOString()})`],
    ["Dirección IP", e.ip],
    ["Navegador", e.userAgent || "No informado"],
    ["Huella del documento (SHA-256)", e.documentSha256.replace(/(.{32})/, "$1 ")],
    ["Referencia", e.requestId],
  ];
  const html = `<h1>Certificado de firma electrónica</h1>
<p>${escapeHtml(e.signerName)} ha firmado electrónicamente el documento que precede a esta página.</p>
<img src="${e.signaturePng}" width="220">
<table data-widths="150,*"><tbody>${rows.map(([k, v]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td>${escapeHtml(v)}</td></tr>`).join("")}</tbody></table>
<p><strong>Declaración aceptada:</strong> ${escapeHtml(e.consent)}</p>
<p>Firma electrónica simple realizada desde el portal de clientes mediante un enlace de acceso personal. La huella permite comprobar que el documento original no ha cambiado.</p>`;
  const evidence = await renderPdf(html, { page_numbers: false }, branding, "Certificado de firma");

  const out = await PDFDocument.load(original);
  const cert = await PDFDocument.load(evidence);
  for (const page of await out.copyPages(cert, cert.getPageIndices())) out.addPage(page);
  return out.save();
}
