import { rateLimit } from "express-rate-limit";

const num = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const tooManyRequests = (message: string) => ({
  success: false,
  message,
});

/**
 * Burst limiter (applies to every request, per IP).
 * Default: max 5 requests per 2 seconds. Request #6 within the window gets 429.
 * Tune with RATE_LIMIT_WINDOW_MS / RATE_LIMIT_MAX in .env.
 */
export const burstLimiter = rateLimit({
  windowMs: num(process.env.RATE_LIMIT_WINDOW_MS, 2_000),
  limit: num(process.env.RATE_LIMIT_MAX, 5),
  standardHeaders: "draft-8", // RateLimit + RateLimit-Policy headers
  legacyHeaders: false,
  message: tooManyRequests("Too many requests, slow down and try again shortly"),
});

/**
 * Sustained limiter for write routes (POST/PATCH), per IP.
 * Default: max 20 writes per minute, on top of the burst limiter.
 */
export const writeLimiter = rateLimit({
  windowMs: num(process.env.WRITE_LIMIT_WINDOW_MS, 60_000),
  limit: num(process.env.WRITE_LIMIT_MAX, 20),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooManyRequests("Too many write requests, try again in a minute"),
});

/**
 * Limiter for failed auth attempts (brute-force protection on the API key).
 * Only 401/403 responses count (not validation errors or conflicts).
 * 10 failures per 15 minutes.
 */
export const authFailureLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode !== 401 && res.statusCode !== 403,
  message: tooManyRequests("Too many failed attempts, try again later"),
});
