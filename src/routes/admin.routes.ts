import { Router } from "express";
import { AdminController } from "../controllers/admin.controller.js";
import { adminRead, adminWrite } from "../middleware/guards.js";
import { validateBody, validateIds, validateQuery } from "../middleware/validate.js";
import {
  adminDeliverySchema,
  adminOrderListQuerySchema,
  adminOrderStatusSchema,
  adminPaymentStatusSchema,
} from "../schemas/index.js";

// Mounted at /api/admin. Requires the x-api-key header or a Telegram admin login.
const router = Router();

router.get("/dashboard", ...adminRead, AdminController.dashboard);
router.get("/orders", ...adminRead, validateQuery(adminOrderListQuerySchema), AdminController.listOrders);
router.get("/orders/:id", ...adminRead, validateIds("id"), AdminController.getOrder);
router.post("/orders/:id/accept", ...adminWrite, validateIds("id"), AdminController.acceptOrder);
router.patch(
  "/orders/:id/delivery",
  ...adminWrite,
  validateIds("id"),
  validateBody(adminDeliverySchema),
  AdminController.setDelivery,
);
router.patch(
  "/orders/:id/status",
  ...adminWrite,
  validateIds("id"),
  validateBody(adminOrderStatusSchema),
  AdminController.setOrderStatus,
);
router.patch(
  "/payments/:id/status",
  ...adminWrite,
  validateIds("id"),
  validateBody(adminPaymentStatusSchema),
  AdminController.setPaymentStatus,
);

export default router;
