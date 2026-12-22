/**
 * The buttons under an order notification.
 * Button data is "order:<action>:<order id>"; presses arrive at the webhook.
 */
import { isAdminTelegramId } from "../middleware/adminAuth.js";
import { OrderService } from "./order.service.js";
import { botApi } from "./telegramApi.js";

export const orderKeyboard = (id: number | string) => ({
  inline_keyboard: [
    [
      { text: "✅ Accept order", callback_data: `order:accept:${id}` },
      { text: "❌ Cancel", callback_data: `order:cancel:${id}` },
    ],
  ],
});

const confirmCancelKeyboard = (id: string) => ({
  inline_keyboard: [
    [
      { text: "Yes, cancel it", callback_data: `order:yescancel:${id}` },
      { text: "Back", callback_data: `order:back:${id}` },
    ],
  ],
});

export interface ButtonPress {
  id: string;
  from: { id: number; first_name: string };
  data?: string | undefined;
  message?: { message_id: number; chat: { id: number }; text?: string | undefined } | undefined;
}

export async function handleOrderButton(press: ButtonPress) {
  const reply = (text?: string) =>
    botApi("answerCallbackQuery", { callback_query_id: press.id, ...(text ? { text, show_alert: true } : {}) });

  const match = /^order:(accept|cancel|yescancel|back):([1-9]\d{0,17})$/.exec(press.data ?? "");
  if (!match || !press.message) return reply();
  // Anyone in a channel can see the buttons; only shop admins may use them.
  if (!isAdminTelegramId(press.from.id)) return reply("Only shop admins can do this.");

  const action = match[1]!;
  const id = match[2]!;
  const at = { chat_id: press.message.chat.id, message_id: press.message.message_id };
  const setButtons = (reply_markup: unknown) => botApi("editMessageReplyMarkup", { ...at, reply_markup });
  // Editing the text without a keyboard also removes the buttons.
  const finish = (result: string) =>
    botApi("editMessageText", { ...at, text: `${press.message!.text ?? `Order #${id}`}\n\n${result}` });

  try {
    const order = await OrderService.getAny(id);
    if (order.status !== "pending") {
      await setButtons({ inline_keyboard: [] });
      return reply(`Order #${id} is already ${order.status}.`);
    }

    if (action === "cancel" || action === "back") {
      await setButtons(action === "cancel" ? confirmCancelKeyboard(id) : orderKeyboard(id));
      return reply();
    }

    if (action === "yescancel") {
      await OrderService.adminSetStatus(id, "cancelled");
      await finish(`❌ Cancelled by ${press.from.first_name}`);
      return reply();
    }

    const waiting = (order.payments as { id: number; status: string }[]).find((p) => p.status === "pending");
    if (!waiting) {
      return reply("The customer needs to choose how to pay again. You'll get a new message when they do.");
    }
    await OrderService.adminSetPaymentStatus(String(waiting.id), "completed");
    await finish(`✅ Accepted by ${press.from.first_name}`);
    return reply();
  } catch (e) {
    console.error("Order button failed:", e instanceof Error ? e.message : e);
    return reply("Could not update the order. Please try from the Orders screen.");
  }
}
