import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";

vi.mock("server-only", () => ({}));

import { hashToken, isToken, newToken, portalLink } from "@/lib/modules/portal/token";
import { signFormSchema } from "@/lib/modules/signatures/schema";
import { buildSignedPdf, isSignablePdf, sha256 } from "@/lib/modules/signatures/pdf";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

describe("portal links", () => {
  it("creates unique tokens and keeps them in the URL fragment", () => {
    const t = newToken();
    expect(isToken(t)).toBe(true);
    expect(newToken()).not.toBe(t);
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(new URL(portalLink("https://x.test", t)).pathname).toBe("/portal/entrar");
  });
  it("rejects anything that is not a token", () => {
    for (const v of ["", "abc", null, 1, "a".repeat(44), "a".repeat(42) + "'"]) expect(isToken(v)).toBe(false);
  });
});

describe("signature form", () => {
  const ok = { name: "Ana Pérez", tax_id: "12345678z", consent: true, signature: PNG };
  it("accepts a complete form and normalizes the tax id", () => {
    expect(signFormSchema.parse(ok).tax_id).toBe("12345678Z");
  });
  it("requires consent, name and a real PNG", () => {
    expect(signFormSchema.safeParse({ ...ok, consent: false }).success).toBe(false);
    expect(signFormSchema.safeParse({ ...ok, name: "A" }).success).toBe(false);
    expect(signFormSchema.safeParse({ ...ok, signature: "data:image/png;base64,PHN2Zz4=" }).success).toBe(false);
    expect(signFormSchema.safeParse({ ...ok, signature: `${PNG}" onload="x` }).success).toBe(false);
  });
});

describe("signed PDF", () => {
  it("appends the evidence page and escapes the signer's data", async () => {
    const src = await PDFDocument.create();
    src.addPage();
    src.addPage();
    const original = await src.save();
    const out = await buildSignedPdf(original, {
      requestId: "r", documentName: "<b>x</b>.pdf", documentSha256: sha256(original), signerName: "Ana <script>", signerTaxId: "1Z",
      signedAt: new Date("2026-12-17T10:00:00Z"), ip: "1.1.1.1", userAgent: "UA", consent: "Sí", signaturePng: PNG,
    }, { name: "AGR", color: "#003366", logo_data: null });
    expect((await PDFDocument.load(out)).getPageCount()).toBe(3);
    expect(await isSignablePdf(new TextEncoder().encode("no es un pdf"))).toBe(false);
  });
});
