/**
 * Configures the bot on Telegram every time the server starts, so nobody has to
 * paste the bot token into a browser address:
 *   - webhook          -> messages to the bot arrive at /api/telegram/webhook
 *   - menu button      -> the "Shop" button next to the message box opens the mini app
 *   - command list     -> what shows up when someone types "/"
 *
 * Opt-in: only runs when TELEGRAM_AUTO_SETUP=true, so running the server on your own
 * computer never steals the webhook from the live site. Failures are logged, not fatal.
 */
export async function setupTelegramBot() {
  if (process.env.TELEGRAM_AUTO_SETUP !== "true") return;

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const appUrl = process.env.MINI_APP_URL;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  // Render provides RENDER_EXTERNAL_URL itself; PUBLIC_URL overrides it for other hosts.
  const publicUrl = (process.env.PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL ?? "").replace(/\/+$/, "");

  if (!token || !appUrl || !secret || !publicUrl) {
    console.error(
      "Telegram auto-setup skipped: need TELEGRAM_BOT_TOKEN, MINI_APP_URL, TELEGRAM_WEBHOOK_SECRET and PUBLIC_URL (or RENDER_EXTERNAL_URL)",
    );
    return;
  }

  const base = process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org";
  const buttonText = process.env.MENU_BUTTON_TEXT ?? "🛍️ Shop";

  const call = async (method: string, payload: unknown) => {
    try {
      const res = await fetch(`${base}/bot${token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      // Never log the URL (it contains the token) or the payload (it contains the secret).
      console.log(`Telegram ${method}: ${res.ok ? "ok" : `failed (${res.status})`}`);
    } catch (e) {
      console.error(`Telegram ${method} failed:`, e instanceof Error ? e.message : e);
    }
  };

  await call("setWebhook", {
    url: `${publicUrl}/api/telegram/webhook`,
    secret_token: secret,
    allowed_updates: ["message", "callback_query"], // callback_query = order buttons
    drop_pending_updates: false,
  });
  await call("setChatMenuButton", {
    menu_button: { type: "web_app", text: buttonText, web_app: { url: appUrl } },
  });
  await call("setMyCommands", {
    commands: [
      { command: "start", description: "Open the shop" },
      { command: "app", description: "Open the shop" },
    ],
  });
}
