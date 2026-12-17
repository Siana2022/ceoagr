import type { SendChannel } from "../types";

export type OutboundMessage = {
  to: string;
  subject: string | null;
  body: string;
  attachments: { filename: string; content: Buffer; contentType: string }[];
  template?: { name: string; language: string; params: string[] } | null;
};

// `retry` tells the outbox whether trying again later can help.
export type SendResult = { ok: true; providerId: string | null } | { ok: false; error: string; retry: boolean };

export type ProviderStatus = { configured: boolean; missing: string[] };

// Every delivery channel sits behind this interface; switching provider means
// writing another implementation, nothing else changes.
export interface ChannelProvider {
  channel: SendChannel;
  status(): ProviderStatus;
  verify(): Promise<{ ok: boolean; error?: string }>;
  send(msg: OutboundMessage): Promise<SendResult>;
}

export function missingEnv(names: string[]): ProviderStatus {
  const missing = names.filter((n) => !process.env[n]?.trim());
  return { configured: missing.length === 0, missing };
}
