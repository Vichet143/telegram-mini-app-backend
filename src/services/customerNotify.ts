/**
 * Tells the customer when their order is shipped, delivered or completed. The bot
 * can only reach people who have started it; a failed send is logged and ignored.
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

const HEADLINES: Record<string, string> = {
  shipped: "🚚 Order #% is on the way.",
  delivered: "📦 Order #% was delivered.",
  completed: "✅ Order #% is complete. Thank you!",
};

/** "22 Dec, 4:30 PM" in the shop's own time zone (the server runs on UTC). */
export const shopTime = (date = new Date()) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: process.env.TIMEZONE || "Asia/Phnom_Penh",
  }).format(date);

export async function notifyCustomer(order: DeliveryOrder) {
  const chat_id = order.users?.telegram_id;
  const headline = HEADLINES[order.status];
  if (!chat_id || !headline) return;

  const lines = [headline.replace("%", String(order.id)), `🕒 ${shopTime()}`];
  const buttons: ({ text: string; url: string } | { text: string; callback_data: string })[][] = [];
  if (order.status === "shipped") {
    if (order.delivery_company) lines.push(`Courier: ${order.delivery_company}`);
    if (order.tracking_code) lines.push(`Tracking code: ${order.tracking_code}`);
    if (order.tracking_url) buttons.push([{ text: "📍 Track delivery", url: order.tracking_url }]);
  }
  if (order.status !== "completed") {
    lines.push("", "Tap the button below when you have your parcel.");
    buttons.push([{ text: "✅ I received it", callback_data: `order:received:${order.id}` }]);
  }

  await botApi("sendMessage", {
    chat_id,
    text: lines.join("\n"),
    ...(buttons.length > 0 ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}
