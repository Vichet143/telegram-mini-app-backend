import type { Request, Response } from "express";
import { CategoryService } from "../services/category.service.js";
import { ApiError } from "../utils/ApiError.js";

// Input is validated by middleware/validate.ts; errors are turned into HTTP
// responses by middleware/errorHandler.ts (Express 5 forwards async throws).

export class CategoryController {
  static async create(req: Request, res: Response) {
    const category = await CategoryService.create(req.body);
    res.status(201).json({ success: true, data: category });
  }

  static async getAll(_req: Request, res: Response) {
    res.json({ success: true, data: await CategoryService.getAll() });
  }

  static async getById(req: Request, res: Response) {
    const category = await CategoryService.getById(String(req.params.id));
    if (!category) throw new ApiError(404, "Category not found");
    res.json({ success: true, data: category });
  }

  static async delete(req: Request, res: Response) {
    await CategoryService.delete(String(req.params.id));
    res.status(204).end();
  }

  static async updateById(req: Request, res: Response) {
    const category = await CategoryService.updateById(String(req.params.id), req.body);
    if (!category) throw new ApiError(404, "Category not found");
    res.json({ success: true, data: category });
  }
}
