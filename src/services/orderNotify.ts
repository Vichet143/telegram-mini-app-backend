/**
 * Tells the shop owner about a new order through the bot.
 *   ORDER_NOTIFY_CHAT_ID set  -> posts there (a channel or group; the bot must be allowed to post)
 *   not set                   -> private message to everyone in ADMIN_TELEGRAM_IDS
 * A failed notification is logged and never affects the order.
 */
interface NewOrder {
  id: number | string;
  total_amount: number | string;
  order_items?: {
    quantity: number;
    unit_price: number | string;
    product_variants?: { size: string | null; color: string | null; products?: { name: string } | null } | null;
  }[];
}

interface Customer {
  first_name: string;
  username: string | null;
}

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

const money = (value: number | string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: process.env.CURRENCY || "USD" }).format(Number(value));

export function orderMessage(order: NewOrder, customer: Customer) {
  const items = order.order_items ?? [];
  const lines = items.slice(0, 30).map((item) => {
    const v = item.product_variants;
    const option = [v?.size, v?.color].filter(Boolean).join(" · ");
    return `• ${v?.products?.name ?? "Item"}${option ? ` (${option})` : ""} × ${item.quantity} = ${money(Number(item.unit_price) * item.quantity)}`;
  });
  if (items.length > lines.length) lines.push(`…and ${items.length - lines.length} more`);

  const who = customer.username ? `${customer.first_name} (@${customer.username})` : customer.first_name;
  return [`🛍️ New order #${order.id}`, `👤 ${who}`, "", ...lines, "", `💰 Total: ${money(order.total_amount)}`].join("\n");
}

export async function notifyNewOrder(order: NewOrder, customer: Customer) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const channels = list(process.env.ORDER_NOTIFY_CHAT_ID);
  const chats = channels.length > 0 ? channels : list(process.env.ADMIN_TELEGRAM_IDS);
  if (!token || chats.length === 0) return;

  const base = process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org";
  const text = orderMessage(order, customer);

  await Promise.all(
    chats.map(async (chat_id) => {
      try {
        const res = await fetch(`${base}/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id, text }),
          signal: AbortSignal.timeout(10_000),
        });
        // Never log the request URL: it contains the bot token.
        if (!res.ok) {
          const reason = ((await res.json().catch(() => null)) as { description?: string } | null)?.description;
          console.error(`Order notification to ${chat_id} failed (${res.status}): ${reason ?? "unknown reason"}`);
        }
      } catch (e) {
        console.error(`Order notification to ${chat_id} failed:`, e instanceof Error ? e.message : e);
      }
    }),
  );
}
