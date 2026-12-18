import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { IS_PROD } from "../config.js";

export const COOKIE_NAME = "cm_sid";
const MAX_AGE_SEC = 60 * 60 * 24 * 365;

declare global {
  namespace Express {
    interface Request {
      sessionId: string | null;
      sessionConfigured: boolean;
    }
  }
}

function getSecret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET belum diset di .env");
  return s;
}

function sign(value: string): string {
  const mac = crypto.createHmac("sha256", getSecret()).update(value).digest("base64url");
  return `${value}.${mac}`;
}

function verify(signed?: string): string | null {
  if (!signed) return null;
  const idx = signed.lastIndexOf(".");
  if (idx < 0) return null;
  const value = signed.slice(0, idx);
  const mac = signed.slice(idx + 1);
  const expected = crypto.createHmac("sha256", getSecret()).update(value).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return value;
}

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function sessionMiddleware(req: Request, res: Response, next: NextFunction): void {
  let configured = true;
  let sessionId: string | null = null;

  try {
    sessionId = verify(parseCookies(req.headers.cookie)[COOKIE_NAME]);
  } catch {
    configured = false;
  }

  if (configured && !sessionId) {
    sessionId = crypto.randomBytes(16).toString("hex");
    try {
      const signed = sign(sessionId);
      const secureFlag = IS_PROD ? "; Secure" : "";
      res.setHeader(
        "Set-Cookie",
        `${COOKIE_NAME}=${encodeURIComponent(signed)}; Path=/; Max-Age=${MAX_AGE_SEC}; HttpOnly; SameSite=Lax${secureFlag}`
      );
    } catch {
      configured = false;
    }
  }

  req.sessionId = configured ? sessionId : null;
  req.sessionConfigured = configured;
  next();
}
