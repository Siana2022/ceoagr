import "server-only";
import type { SendChannel } from "../types";
import { emailProvider } from "./email";
import { whatsappProvider } from "./whatsapp";
import type { ChannelProvider } from "./types";

export const PROVIDERS: Record<SendChannel, ChannelProvider> = { email: emailProvider, whatsapp: whatsappProvider };
