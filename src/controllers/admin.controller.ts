import type { Request, Response } from "express";
import { notifyCustomer } from "../services/customerNotify.js";
import { DashboardService } from "../services/dashboard.service.js";
import { OrderService } from "../services/order.service.js";

export class AdminController {
  static async dashboard(_req: Request, res: Response) {
    res.json({ success: true, data: await DashboardService.get() });
  }

  static async listOrders(_req: Request, res: Response) {
    const { limit, offset, status } = res.locals.query;
    const { items, total } = await OrderService.listAll(limit, offset, status);
    res.json({ success: true, data: items, pagination: { total, limit, offset } });
  }

  static async getOrder(req: Request, res: Response) {
    res.json({ success: true, data: await OrderService.getAny(String(req.params.id)) });
  }

  static async acceptOrder(req: Request, res: Response) {
    res.json({ success: true, data: await OrderService.adminAccept(String(req.params.id)) });
  }

  static async setDelivery(req: Request, res: Response) {
    const order = await OrderService.adminSetDelivery(String(req.params.id), req.body);
    res.json({ success: true, data: order });
    void notifyCustomer(order);
  }

  static async setOrderStatus(req: Request, res: Response) {
    const order = await OrderService.adminSetStatus(String(req.params.id), req.body.status);
    res.json({ success: true, data: order });
    void notifyCustomer(order);
  }

  static async setPaymentStatus(req: Request, res: Response) {
    const order = await OrderService.adminSetPaymentStatus(String(req.params.id), req.body.status);
    res.json({ success: true, data: order });
  }
}
