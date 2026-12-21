import type { NextFunction, Request, Response } from "express";
import { z } from "zod";

const fail = (res: Response, message: string) =>
  res.status(400).json({ success: false, message });

/** Validates req.body, replaces it with the parsed (trimmed, unknown-keys-rejected) value. */
export const validateBody =
  (schema: z.ZodType) => (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      return fail(res, result.error.issues[0]?.message ?? "Invalid request body");
    }
    req.body = result.data;
    next();
  };

/** Validates req.query; the parsed value is available as res.locals.query. */
export const validateQuery =
  (schema: z.ZodType) => (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return fail(res, result.error.issues[0]?.message ?? "Invalid query");
    }
    res.locals.query = result.data;
    next();
  };

// Positive integers that fit Postgres bigint (max 19 digits).
const idPattern = /^[1-9]\d{0,17}$/;

/** Validates one or more numeric route params, e.g. validateIds("id") or validateIds("id", "variantId"). */
export const validateIds =
  (...names: string[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    for (const name of names) {
      if (!idPattern.test(String(req.params[name]))) {
        return fail(res, `Invalid ${name}`);
      }
    }
    next();
  };

/** Back-compat for the categories routes. */
export const validateId = validateIds("id");

export { createCategorySchema, updateCategorySchema } from "../schemas/index.js";
