import "server-only";
import nodemailer from "nodemailer";
import { textToHtml } from "../text";
import { missingEnv, type ChannelProvider } from "./types";

// Works with any SMTP account: SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM and optional SMTP_PORT (587).
function transport() {
  const port = Number(process.env.SMTP_PORT || 587);
  const local = ["localhost", "127.0.0.1"].includes(process.env.SMTP_HOST ?? "");
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465 && !local, // never send credentials or mail in the clear
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

function describe(e: unknown): { error: string; retry: boolean } {
  const err = e as { code?: string; responseCode?: number };
  if (err.code === "EAUTH") return { error: "El servidor de correo rechazó el usuario o la contraseña.", retry: false };
  if (err.responseCode && err.responseCode >= 500) return { error: `El servidor de correo rechazó el mensaje (código ${err.responseCode}).`, retry: false };
  if (err.responseCode) return { error: `El servidor de correo lo ha aplazado (código ${err.responseCode}).`, retry: true };
  return { error: `No se pudo conectar con el servidor de correo${err.code ? ` (${err.code})` : ""}.`, retry: true };
}

export const emailProvider: ChannelProvider = {
  channel: "email",
  status: () => missingEnv(["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM"]),
  async verify() {
    try {
      await transport().verify();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: describe(e).error };
    }
  },
  async send(msg) {
    try {
      const info = await transport().sendMail({
        from: process.env.SMTP_FROM,
        to: msg.to,
        subject: msg.subject ?? "",
        text: msg.body,
        html: textToHtml(msg.body),
        attachments: msg.attachments,
      });
      return { ok: true, providerId: info.messageId ?? null };
    } catch (e) {
      return { ok: false, ...describe(e) };
    }
  },
};
