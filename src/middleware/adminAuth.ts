import { timingSafeEqual, createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

const configuredKey = () => {
  const key = process.env.ADMIN_API_KEY;
  return key && key.length >= 32 ? key : null;
};

// Hash both sides so lengths match and the comparison is constant-time.
const keyMatches = (provided: string, expected: string) =>
  timingSafeEqual(sha256(provided), sha256(expected));

/**
 * Protects admin routes. The caller must send `x-api-key: <ADMIN_API_KEY>`.
 * Fails closed: if ADMIN_API_KEY is not configured, admin routes are refused.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const expected = configuredKey();

  if (!expected) {
    console.error("ADMIN_API_KEY is missing or shorter than 32 characters");
    return res.status(503).json({ success: false, message: "Service unavailable" });
  }

  if (!keyMatches(req.get("x-api-key") ?? "", expected)) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  next();
}

/** For public routes that show more to an admin (e.g. inactive products). Never rejects. */
export function optionalAdmin(req: Request, res: Response, next: NextFunction) {
  const expected = configuredKey();
  const provided = req.get("x-api-key");
  res.locals.isAdmin = Boolean(expected && provided && keyMatches(provided, expected));
  next();
}

export const isAdmin = (res: Response) => res.locals.isAdmin === true;
