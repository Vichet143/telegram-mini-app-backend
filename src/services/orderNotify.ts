/**
 * Tells the shop owner about orders through the bot.
 *   ORDER_NOTIFY_CHAT_ID set  -> posts there (a channel or group; the bot must be allowed to post)
 *   not set                   -> private message to everyone in ADMIN_TELEGRAM_IDS
 * A failed notification is logged and never affects the order.
 */
import { orderKeyboard } from "./orderButtons.js";
import { botApi } from "./telegramApi.js";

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

const who = (c: Customer) => (c.username ? `${c.first_name} (@${c.username})` : c.first_name);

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

  return [`🛍️ New order #${order.id}`, `👤 ${who(customer)}`, "", ...lines, "", `💰 Total: ${money(order.total_amount)}`].join("\n");
}

/** Sends an order message, with its Accept / Cancel buttons, to the shop. */
async function sendToShop(orderId: number | string, text: string) {
  const channels = list(process.env.ORDER_NOTIFY_CHAT_ID);
  const chats = channels.length > 0 ? channels : list(process.env.ADMIN_TELEGRAM_IDS);
  await Promise.all(chats.map((chat_id) => botApi("sendMessage", { chat_id, text, reply_markup: orderKeyboard(orderId) })));
}

export const notifyNewOrder = (order: NewOrder, customer: Customer) => sendToShop(order.id, orderMessage(order, customer));

/** The customer chose how to pay, so the order can now be accepted. */
export function notifyPaymentRequest(
  orderId: number | string,
  payment: { amount: number | string; payment_method: string },
  customer: Customer,
) {
  const method = payment.payment_method.replace(/[_-]+/g, " ");
  const text = [
    `💳 Order #${orderId} is ready to accept`,
    `👤 ${who(customer)}`,
    `Pays by: ${method.charAt(0).toUpperCase()}${method.slice(1)}`,
    `💰 Total: ${money(payment.amount)}`,
  ].join("\n");
  return sendToShop(orderId, text);
}
