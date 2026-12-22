import type { Request, Response } from "express";
import { isAdmin } from "../middleware/adminAuth.js";
import { ProductService } from "../services/product.service.js";

export class ProductController {
  static async list(_req: Request, res: Response) {
    const { limit, offset, category_id } = res.locals.query;
    const { items, total } = await ProductService.list({
      limit,
      offset,
      category_id,
      includeInactive: isAdmin(res), // inactive products are visible to admins only
    });
    res.json({ success: true, data: items, pagination: { total, limit, offset } });
  }

  static async getById(req: Request, res: Response) {
    const product = await ProductService.getById(String(req.params.id), isAdmin(res));
    res.json({ success: true, data: product });
  }

  static async create(req: Request, res: Response) {
    res.status(201).json({ success: true, data: await ProductService.create(req.body) });
  }

  static async update(req: Request, res: Response) {
    res.json({ success: true, data: await ProductService.update(String(req.params.id), req.body) });
  }

  static async delete(req: Request, res: Response) {
    await ProductService.delete(String(req.params.id));
    res.status(204).end();
  }

  static async createVariant(req: Request, res: Response) {
    const data = await ProductService.createVariant(String(req.params.id), req.body);
    res.status(201).json({ success: true, data });
  }

  static async updateVariant(req: Request, res: Response) {
    const data = await ProductService.updateVariant(String(req.params.id), req.body);
    res.json({ success: true, data });
  }

  static async deleteVariant(req: Request, res: Response) {
    await ProductService.deleteVariant(String(req.params.id));
    res.status(204).end();
  }

  static async createImage(req: Request, res: Response) {
    const data = await ProductService.createImage(String(req.params.id), req.body);
    res.status(201).json({ success: true, data });
  }

  static async setPrimaryImage(req: Request, res: Response) {
    await ProductService.setPrimaryImage(String(req.params.id));
    res.json({ success: true });
  }

  static async deleteImage(req: Request, res: Response) {
    await ProductService.deleteImage(String(req.params.id));
    res.status(204).end();
  }
}
