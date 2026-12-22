import { Router } from "express";
import { CategoryController } from "../controllers/category.controller.js";
import { adminWrite } from "../middleware/guards.js";
import { validateBody, validateIds } from "../middleware/validate.js";
import { createCategorySchema, updateCategorySchema } from "../schemas/index.js";

const router = Router();

// Public reads
router.get("/", CategoryController.getAll);
router.get("/:id", validateIds("id"), CategoryController.getById);

// Admin writes
router.post("/", ...adminWrite, validateBody(createCategorySchema), CategoryController.create);
router.patch(
  "/:id",
  ...adminWrite,
  validateIds("id"),
  validateBody(updateCategorySchema),
  CategoryController.updateById,
);

router.delete("/:id", ...adminWrite, validateIds("id"), CategoryController.delete);

export default router;
