import { timingSafeEqual, createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { verifyInitData } from "./telegramAuth.js";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

const configuredKey = () => {
  const key = process.env.ADMIN_API_KEY;
  return key && key.length >= 32 ? key : null;
};

// Hash both sides so lengths match and the comparison is constant-time.
const keyMatches = (provided: string, expected: string) =>
  timingSafeEqual(sha256(provided), sha256(expected));

// Telegram user ids allowed to manage the shop from inside the mini app:
//   ADMIN_TELEGRAM_IDS=123456789,987654321
const adminTelegramIds = () =>
  new Set(
    (process.env.ADMIN_TELEGRAM_IDS ?? "")
      .split(",")
      .map((v) => Number(v.trim()))
      .filter((n) => Number.isInteger(n) && n > 0),
  );

export const isAdminTelegramId = (telegramId: number) => adminTelegramIds().has(telegramId);

/** True when the request carries a valid Telegram login (initData) of a listed admin. */
function hasAdminTelegramLogin(req: Request): boolean {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const match = /^tma (.+)$/i.exec(req.get("authorization") ?? "");
  if (!botToken || !match || adminTelegramIds().size === 0) return false;
  const maxAge = Number(process.env.TELEGRAM_AUTH_MAX_AGE_SECONDS) || 86_400;
  const user = verifyInitData(match[1]!, botToken, maxAge);
  return user !== null && isAdminTelegramId(user.id);
}

/** Valid x-api-key, or a Telegram login of a user listed in ADMIN_TELEGRAM_IDS. */
function requestIsAdmin(req: Request): boolean {
  const expected = configuredKey();
  const provided = req.get("x-api-key");
  if (expected && provided && keyMatches(provided, expected)) return true;
  return hasAdminTelegramLogin(req);
}

/**
 * Protects admin routes. The caller must send either
 *   x-api-key: <ADMIN_API_KEY>           (scripts / curl), or
 *   Authorization: tma <initData>        (the mini app, for Telegram ids in ADMIN_TELEGRAM_IDS).
 * Fails closed: with neither ADMIN_API_KEY nor ADMIN_TELEGRAM_IDS configured, admin routes are refused.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!configuredKey() && adminTelegramIds().size === 0) {
    console.error("Neither ADMIN_API_KEY (32+ chars) nor ADMIN_TELEGRAM_IDS is configured");
    return res.status(503).json({ success: false, message: "Service unavailable" });
  }

  if (!requestIsAdmin(req)) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  next();
}

/** For public routes that show more to an admin (e.g. inactive products). Never rejects. */
export function optionalAdmin(req: Request, res: Response, next: NextFunction) {
  res.locals.isAdmin = requestIsAdmin(req);
  next();
}

export const isAdmin = (res: Response) => res.locals.isAdmin === true;
