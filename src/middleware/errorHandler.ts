import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/ApiError.js";

// Short error codes raised by the SQL functions in 003_shop_functions.sql.
const DB_FUNCTION_ERRORS: Record<string, [number, string]> = {
  cart_empty: [400, "Your cart is empty"],
  item_unavailable: [409, "An item in your cart is no longer available"],
  insufficient_stock: [409, "Not enough stock for an item in your cart"],
  order_not_found: [404, "Order not found"],
  order_not_cancellable: [409, "Only pending orders can be cancelled"],
  payment_not_found: [404, "Payment not found"],
  invalid_transition: [409, "That status change is not allowed"],
  order_not_payable: [409, "Order is not awaiting payment"],
  amount_mismatch: [409, "Payment amount does not match the order total"],
  image_not_found: [404, "Image not found"],
};

// Postgres error codes (SQLSTATE).
const PG_ERRORS: Record<string, [number, string]> = {
  "23505": [409, "Already exists"],
  "23503": [409, "Referenced record does not exist or is still in use"],
  "23514": [400, "Value breaks a database rule"],
  "22003": [400, "Number out of range"],
  "22P02": [400, "Invalid value"],
};

/**
 * Single place where every error becomes an HTTP response.
 * Controllers just throw (Express 5 forwards async errors here).
 * Database messages and stack traces are never sent to the client.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, message: err.message });
  }

  const e = err as { code?: string; message?: string; status?: number; statusCode?: number };

  const fn = e.message ? DB_FUNCTION_ERRORS[e.message] : undefined;
  if (fn) {
    return res.status(fn[0]).json({ success: false, message: fn[1] });
  }

  const pg = e.code ? PG_ERRORS[e.code] : undefined;
  if (pg) {
    return res.status(pg[0]).json({ success: false, message: pg[1] });
  }

  // body-parser errors (malformed JSON = 400, too large = 413)
  const status = e.status ?? e.statusCode;
  if (typeof status === "number" && status >= 400 && status < 500) {
    return res.status(status).json({
      success: false,
      message: status === 413 ? "Request body too large" : "Bad request",
    });
  }

  console.error(err);
  return res.status(500).json({ success: false, message: "Internal server error" });
}
