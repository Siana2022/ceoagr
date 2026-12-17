import { createHash, randomBytes } from "node:crypto";

export const newToken = () => randomBytes(32).toString("base64url");
export const isToken = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// The token travels in the URL fragment: browsers never send it to a server,
// so it stays out of access logs, referrers and mail link scanners.
export const portalLink = (base: string, token: string) => `${base}/portal/entrar#${token}`;
