import { Router } from "express";
import { CustomerController } from "../controllers/customer.controller.js";
import { customerRead, customerWrite } from "../middleware/guards.js";
import { validateBody, validateIds, validateQuery } from "../middleware/validate.js";
import { cartItemSchema, createPaymentSchema, paginationSchema } from "../schemas/index.js";

// Mounted at /api. Every route needs a valid Telegram login (Authorization: tma <initData>).
// Everything is scoped to the logged-in user; ids from the client are never trusted.
const router = Router();

router.get("/me", ...customerRead, CustomerController.me);

// ----- cart -----
router.get("/cart", ...customerRead, CustomerController.getCart);
router.put("/cart/items", ...customerWrite, validateBody(cartItemSchema), CustomerController.setCartItem);
router.delete("/cart/items/:variantId", ...customerWrite, validateIds("variantId"), CustomerController.removeCartItem);
router.delete("/cart", ...customerWrite, CustomerController.clearCart);

// ----- orders -----
router.post("/orders", ...customerWrite, CustomerController.createOrder);
router.get("/orders", ...customerRead, validateQuery(paginationSchema), CustomerController.listOrders);
router.get("/orders/:id", ...customerRead, validateIds("id"), CustomerController.getOrder);
router.post("/orders/:id/received", ...customerWrite, validateIds("id"), CustomerController.confirmReceived);
router.post("/orders/:id/cancel", ...customerWrite, validateIds("id"), CustomerController.cancelOrder);
router.post(
  "/orders/:id/payments",
  ...customerWrite,
  validateIds("id"),
  validateBody(createPaymentSchema),
  CustomerController.createPayment,
);

export default router;
