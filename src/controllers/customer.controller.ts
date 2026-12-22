import type { Request, Response } from "express";
import { isAdminTelegramId } from "../middleware/adminAuth.js";
import { currentUser } from "../middleware/telegramAuth.js";
import { CartService } from "../services/cart.service.js";
import { OrderService } from "../services/order.service.js";
import { notifyOrder, notifyReceived } from "../services/orderNotify.js";
import { findOrCreateUser } from "../services/user.service.js";

export class CustomerController {
  // ---------- profile ----------
  static async me(_req: Request, res: Response) {
    // requireTelegramUser already created/updated the user row.
    const user = currentUser(res);
    res.json({ success: true, data: { ...user, is_admin: isAdminTelegramId(user.telegram_id) } });
  }

  // ---------- cart ----------
  static async getCart(_req: Request, res: Response) {
    res.json({ success: true, data: await CartService.get(currentUser(res).id) });
  }

  static async setCartItem(req: Request, res: Response) {
    const { variant_id, quantity } = req.body;
    const data = await CartService.setItem(currentUser(res).id, variant_id, quantity);
    res.json({ success: true, data });
  }

  static async removeCartItem(req: Request, res: Response) {
    await CartService.removeItem(currentUser(res).id, String(req.params.variantId));
    res.status(204).end();
  }

  static async clearCart(_req: Request, res: Response) {
    await CartService.clear(currentUser(res).id);
    res.status(204).end();
  }

  // ---------- orders ----------
  static async createOrder(_req: Request, res: Response) {
    const order = await OrderService.create(currentUser(res).id);
    res.status(201).json({ success: true, data: order });
  }

  static async listOrders(_req: Request, res: Response) {
    const { limit, offset } = res.locals.query;
    const { items, total } = await OrderService.listForUser(currentUser(res).id, limit, offset);
    res.json({ success: true, data: items, pagination: { total, limit, offset } });
  }

  static async getOrder(req: Request, res: Response) {
    const order = await OrderService.getForUser(currentUser(res).id, String(req.params.id));
    res.json({ success: true, data: order });
  }

  static async cancelOrder(req: Request, res: Response) {
    const order = await OrderService.cancelForUser(currentUser(res).id, String(req.params.id));
    res.json({ success: true, data: order });
  }

  static async confirmReceived(req: Request, res: Response) {
    const user = currentUser(res);
    const order = await OrderService.confirmReceived(user.id, String(req.params.id));
    res.json({ success: true, data: order });
    void notifyReceived(String(req.params.id), user);
  }

  static async createPayment(req: Request, res: Response) {
    const user = currentUser(res);
    const payment = await OrderService.createPayment(
      user.id,
      String(req.params.id),
      req.body.payment_method,
    );
    res.status(201).json({ success: true, data: payment });
    // The shop hears about the order now. After the response, so the customer never waits.
    OrderService.getForUser(user.id, String(req.params.id))
      .then((order) => notifyOrder(order, payment.payment_method, user))
      .catch((e) => console.error("Order notification failed:", e instanceof Error ? e.message : e));
  }
}
