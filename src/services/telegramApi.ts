/** Calls a Telegram Bot API method. Failures are logged and never thrown. */
export async function botApi(method: string, payload: unknown): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  const base = process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org";
  try {
    const res = await fetch(`${base}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    // Never log the request URL: it contains the bot token.
    if (!res.ok) {
      const reason = ((await res.json().catch(() => null)) as { description?: string } | null)?.description;
      console.error(`Telegram ${method} failed (${res.status}): ${reason ?? "unknown reason"}`);
    }
    return res.ok;
  } catch (e) {
    console.error(`Telegram ${method} failed:`, e instanceof Error ? e.message : e);
    return false;
  }
}
