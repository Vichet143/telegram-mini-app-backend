import { Router } from "express";
import { ProductController } from "../controllers/product.controller.js";
import { optionalAdmin } from "../middleware/adminAuth.js";
import { adminWrite } from "../middleware/guards.js";
import { validateBody, validateIds, validateQuery } from "../middleware/validate.js";
import {
  createImageSchema,
  createProductSchema,
  createVariantSchema,
  productListQuerySchema,
  updateProductSchema,
  updateVariantSchema,
} from "../schemas/index.js";

// Mounted at /api. Public reads, admin writes.
const router = Router();

// ----- products -----
router.get("/products", optionalAdmin, validateQuery(productListQuerySchema), ProductController.list);
router.get("/products/:id", optionalAdmin, validateIds("id"), ProductController.getById);
router.post("/products", ...adminWrite, validateBody(createProductSchema), ProductController.create);
router.patch(
  "/products/:id",
  ...adminWrite,
  validateIds("id"),
  validateBody(updateProductSchema),
  ProductController.update,
);

router.delete("/products/:id", ...adminWrite, validateIds("id"), ProductController.delete);

// ----- variants -----
router.post(
  "/products/:id/variants",
  ...adminWrite,
  validateIds("id"),
  validateBody(createVariantSchema),
  ProductController.createVariant,
);
router.patch(
  "/variants/:id",
  ...adminWrite,
  validateIds("id"),
  validateBody(updateVariantSchema),
  ProductController.updateVariant,
);

router.delete("/variants/:id", ...adminWrite, validateIds("id"), ProductController.deleteVariant);

// ----- images -----
router.post(
  "/products/:id/images",
  ...adminWrite,
  validateIds("id"),
  validateBody(createImageSchema),
  ProductController.createImage,
);
router.post("/images/:id/primary", ...adminWrite, validateIds("id"), ProductController.setPrimaryImage);
router.delete("/images/:id", ...adminWrite, validateIds("id"), ProductController.deleteImage);

export default router;
