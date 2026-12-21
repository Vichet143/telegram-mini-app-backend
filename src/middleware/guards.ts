import { requireAdmin } from "./adminAuth.js";
import { authFailureLimiter, writeLimiter } from "./rateLimit.js";
import { requireTelegramUser } from "./telegramAuth.js";

// Reusable middleware stacks. Order matters: limiters run before the auth check
// so brute-force attempts are throttled before any work is done.
export const adminRead = [authFailureLimiter, requireAdmin];
export const adminWrite = [writeLimiter, authFailureLimiter, requireAdmin];
export const customerRead = [authFailureLimiter, requireTelegramUser];
export const customerWrite = [writeLimiter, authFailureLimiter, requireTelegramUser];
