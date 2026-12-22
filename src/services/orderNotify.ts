/**
 * Tells the shop owner about an order through the bot, once the customer has chosen how to pay.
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

const METHODS: Record<string, string> = {
  cash_on_delivery: "Cash on delivery",
  bank_transfer: "Bank transfer",
  khqr: "KHQR",
};

export function orderMessage(order: NewOrder, paymentMethod: string, customer: Customer) {
  const items = order.order_items ?? [];
  const lines = items.slice(0, 30).map((item) => {
    const v = item.product_variants;
    const option = [v?.size, v?.color].filter(Boolean).join(" · ");
    return `• ${v?.products?.name ?? "Item"}${option ? ` (${option})` : ""} × ${item.quantity} = ${money(Number(item.unit_price) * item.quantity)}`;
  });
  if (items.length > lines.length) lines.push(`…and ${items.length - lines.length} more`);

  return [`🛍️ New order #${order.id}`, `👤 ${who(customer)}`, "", ...lines, "", `💳 ${METHODS[paymentMethod] ?? paymentMethod}`, `💰 Total: ${money(order.total_amount)}`].join("\n");
}

const shopChats = () => {
  const channels = list(process.env.ORDER_NOTIFY_CHAT_ID);
  return channels.length > 0 ? channels : list(process.env.ADMIN_TELEGRAM_IDS);
};

export async function notifyReceived(orderId: number | string, customer: Customer) {
  const text = `🎉 Order #${orderId} is complete\n👤 ${who(customer)} received it.`;
  await Promise.all(shopChats().map((chat_id) => botApi("sendMessage", { chat_id, text })));
}

/** Sends the order, with its Accept / Cancel buttons, to the shop. */
export async function notifyOrder(order: NewOrder, paymentMethod: string, customer: Customer) {
  const text = orderMessage(order, paymentMethod, customer);
  await Promise.all(shopChats().map((chat_id) => botApi("sendMessage", { chat_id, text, reply_markup: orderKeyboard(order.id) })));
}
