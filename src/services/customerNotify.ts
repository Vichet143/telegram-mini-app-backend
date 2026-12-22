/**
 * Tells the customer when their order is on the way or delivered. The bot can
 * only reach people who have started it; a failed send is logged and ignored.
 */
import { botApi } from "./telegramApi.js";

interface DeliveryOrder {
  id: number | string;
  status: string;
  delivery_company?: string | null;
  tracking_code?: string | null;
  tracking_url?: string | null;
  users?: { telegram_id: number } | null;
}

export async function notifyCustomer(order: DeliveryOrder) {
  const chat_id = order.users?.telegram_id;
  if (!chat_id || (order.status !== "shipped" && order.status !== "delivered")) return;

  const lines =
    order.status === "delivered"
      ? [`✅ Order #${order.id} was delivered. Thank you!`]
      : [`🚚 Order #${order.id} is on the way.`];
  if (order.status === "shipped") {
    if (order.delivery_company) lines.push(`Courier: ${order.delivery_company}`);
    if (order.tracking_code) lines.push(`Tracking code: ${order.tracking_code}`);
  }

  await botApi("sendMessage", {
    chat_id,
    text: lines.join("\n"),
    ...(order.status === "shipped" && order.tracking_url
      ? { reply_markup: { inline_keyboard: [[{ text: "📍 Track delivery", url: order.tracking_url }]] } }
      : {}),
  });
}
