// Contract for electronic signature services. `internal` (simple signature in
// our own portal) is the only one today. A qualified/advanced service such as
// Signaturit, Viafirma or DocuSign would implement this and be added to the
// registry; requests already store `provider` and `provider_ref`.

export type SignatureRequestInput = {
  requestId: string;
  documentName: string;
  pdf: Uint8Array;
  signer: { name: string; email: string | null; phone: string | null };
  message: string | null;
  expiresAt: string;
};

export interface SignatureProvider {
  id: string;
  status(): { configured: boolean; missing: string[] };
  // Sends the document to the service; returns its own reference.
  create(input: SignatureRequestInput): Promise<{ ok: true; ref: string | null } | { ok: false; error: string }>;
}

export const internalProvider: SignatureProvider = {
  id: "internal",
  status: () => ({ configured: true, missing: [] }),
  // Nothing to send: the client signs in the portal (see sign.ts).
  create: async () => ({ ok: true, ref: null }),
};

const REGISTRY: Record<string, SignatureProvider> = { internal: internalProvider };

export const signatureProvider = (): SignatureProvider => REGISTRY[process.env.SIGNATURE_PROVIDER ?? "internal"] ?? internalProvider;
