import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { findOrCreateUser } from "../services/user.service.js";

const telegramUserSchema = z.object({
  id: z.number().int().positive(),
  first_name: z.string(),
  username: z.string().optional(),
});

export type TelegramUser = z.infer<typeof telegramUserSchema>;
export interface AuthUser {
  id: number; // users.id (our database id)
  telegram_id: number;
  first_name: string;
  username: string | null;
}

/**
 * Verifies Telegram Mini App `initData`
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 * Returns the Telegram user, or null if the signature, age or shape is wrong.
 */
export function verifyInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds: number,
  nowMs: number = Date.now(),
): TelegramUser | null {
  if (!initData || initData.length > 4096) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return null;
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const given = Buffer.from(hash, "hex");
  if (given.length !== expected.length || !timingSafeEqual(expected, given)) return null;

  // Reject old (replayed) or future-dated data.
  const authDate = Number(params.get("auth_date"));
  if (!Number.isInteger(authDate) || authDate <= 0) return null;
  const ageSeconds = nowMs / 1000 - authDate;
  if (ageSeconds > maxAgeSeconds || ageSeconds < -60) return null;

  try {
    const parsed = telegramUserSchema.safeParse(JSON.parse(params.get("user") ?? ""));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Customer authentication. The mini app sends:
 *   Authorization: tma <window.Telegram.WebApp.initData>
 * On success `res.locals.user` is the customer's row in `users`
 * (created on first visit). Fails closed if TELEGRAM_BOT_TOKEN is not set.
 */
export async function requireTelegramUser(req: Request, res: Response, next: NextFunction) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    console.error("TELEGRAM_BOT_TOKEN is not set");
    return res.status(503).json({ success: false, message: "Service unavailable" });
  }

  const header = req.get("authorization") ?? "";
  const match = /^tma (.+)$/i.exec(header);
  const maxAge = Number(process.env.TELEGRAM_AUTH_MAX_AGE_SECONDS) || 86_400;

  const tgUser = match ? verifyInitData(match[1]!, botToken, maxAge) : null;
  if (!tgUser) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  const user = await findOrCreateUser(tgUser);
  res.locals.user = {
    id: user.id,
    telegram_id: user.telegram_id,
    first_name: user.first_name,
    username: user.username,
  } satisfies AuthUser;
  next();
}

export const currentUser = (res: Response) => res.locals.user as AuthUser;
