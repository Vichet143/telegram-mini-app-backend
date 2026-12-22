import { createHash, timingSafeEqual } from "node:crypto";
import express, { Router, type Request, type Response } from "express";
import { z } from "zod";
import { handleOrderButton } from "../services/orderButtons.js";

// Receives messages sent to the bot (Telegram "webhook") and answers with a
// button that opens the mini app.
//
// Security: Telegram includes the secret you chose in setWebhook in the header
// X-Telegram-Bot-Api-Secret-Token. Anyone else calling this URL is rejected.
//
// Mounted BEFORE the per-IP burst limiter: all updates come from a few Telegram
// servers, so a 5-per-2-seconds IP limit would drop real customers' messages.

const sha256 = (v: string) => createHash("sha256").update(v).digest();

const updateSchema = z.object({
  message: z
    .object({
      chat: z.object({ id: z.number(), type: z.string() }),
      text: z.string().optional(),
    })
    .optional(),
  callback_query: z
    .object({
      id: z.string(),
      from: z.object({ id: z.number(), first_name: z.string() }),
      data: z.string().optional(),
      message: z
        .object({ message_id: z.number(), chat: z.object({ id: z.number() }), text: z.string().optional() })
        .optional(),
    })
    .optional(),
});

async function sendWelcome(chatId: number) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const appUrl = process.env.MINI_APP_URL;
  if (!token || !appUrl) {
    console.error("TELEGRAM_BOT_TOKEN or MINI_APP_URL is not set; cannot reply");
    return;
  }

  const base = process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org";
  const storeName = process.env.STORE_NAME ?? "Thrift Studio";

  const res = await fetch(`${base}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: `Welcome to ${storeName} 👋\nTap the button below to browse and order.`,
      reply_markup: {
        inline_keyboard: [[{ text: "🛍️ Open shop", web_app: { url: appUrl } }]],
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });

  // Never log the request URL: it contains the bot token.
  if (!res.ok) console.error(`Telegram sendMessage failed with status ${res.status}`);
}

const router = Router();

router.post(
  "/webhook",
  express.json({ limit: "50kb" }),
  async (req: Request, res: Response) => {
    const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!expected) {
      console.error("TELEGRAM_WEBHOOK_SECRET is not set");
      return res.sendStatus(503);
    }

    const provided = req.get("x-telegram-bot-api-secret-token") ?? "";
    if (!timingSafeEqual(sha256(provided), sha256(expected))) {
      return res.sendStatus(401);
    }

    // Answer Telegram right away; it retries (and piles up) if we are slow.
    res.sendStatus(200);

    const update = updateSchema.safeParse(req.body);
    const message = update.success ? update.data.message : undefined;
    const press = update.success ? update.data.callback_query : undefined;
    if (press) {
      handleOrderButton(press).catch((e) => console.error("Order button failed:", e instanceof Error ? e.message : e));
    }
    // Only private chats (one person talking to the bot), never groups.
    if (message && message.chat.type === "private") {
      sendWelcome(message.chat.id).catch((e) =>
        console.error("Failed to send welcome message:", e instanceof Error ? e.message : e),
      );
    }
  },
);

export default router;
