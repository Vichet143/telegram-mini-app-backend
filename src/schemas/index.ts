import { z } from "zod";

// ---------- building blocks ----------
const text = (label: string, max: number) =>
  z
    .string({ error: `${label} must be a string` })
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

const optionalLabel = (label: string, max: number) =>
  z
    .string({ error: `${label} must be a string` })
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .nullable();

const imageUrl = z
  .string({ error: "image_url must be a string" })
  .trim()
  .max(2048, "image_url is too long")
  .refine((value) => {
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  }, "image_url must be a valid https URL");

const positiveInt = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .int(`${label} must be a whole number`)
    .positive(`${label} must be positive`)
    .max(Number.MAX_SAFE_INTEGER, `${label} is too large`);

// Money: 0 .. 9,999,999,999.99 with at most 2 decimals.
const money = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .min(0, `${label} cannot be negative`)
    .max(9_999_999_999.99, `${label} is too large`)
    .refine((v) => Number.isInteger(Number((v * 100).toFixed(6))), {
      message: `${label} can have at most 2 decimal places`,
    });

const nonEmpty = <T extends z.ZodType>(schema: T, message: string) =>
  schema.refine((v) => Object.keys(v as object).length > 0, { message });

// ---------- pagination ----------
export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

// ---------- categories ----------
// .strict() rejects unknown keys (blocks mass-assignment like id / created_at).
export const createCategorySchema = z
  .object({
    name: text("name", 100),
    description: text("description", 1000),
    image_url: imageUrl,
  })
  .strict();

export const updateCategorySchema = nonEmpty(
  createCategorySchema.partial().strict(),
  "Provide at least one of: name, description, image_url",
);

// ---------- products ----------
export const productListQuerySchema = paginationSchema.extend({
  category_id: z.coerce.number().int().positive().optional(),
});

export const createProductSchema = z
  .object({
    category_id: positiveInt("category_id"),
    name: text("name", 200),
    description: z.string().trim().max(5000, "description is too long").default(""),
    price: money("price"),
    is_active: z.boolean().default(true),
  })
  .strict();

export const updateProductSchema = nonEmpty(
  z
    .object({
      category_id: positiveInt("category_id"),
      name: text("name", 200),
      description: z.string().trim().max(5000, "description is too long"),
      price: money("price"),
      is_active: z.boolean(),
    })
    .partial()
    .strict(),
  "Provide at least one field to update",
);

// ---------- variants ----------
export const createVariantSchema = z
  .object({
    size: optionalLabel("size", 50).default(null),
    color: optionalLabel("color", 50).default(null),
    sku: text("sku", 64),
    stock_quantity: z
      .number({ error: "stock_quantity must be a number" })
      .int("stock_quantity must be a whole number")
      .min(0, "stock_quantity cannot be negative")
      .max(1_000_000, "stock_quantity is too large")
      .default(0),
  })
  .strict();

export const updateVariantSchema = nonEmpty(
  createVariantSchema
    .extend({
      size: optionalLabel("size", 50),
      color: optionalLabel("color", 50),
      stock_quantity: z.number().int().min(0).max(1_000_000),
    })
    .partial()
    .strict(),
  "Provide at least one field to update",
);

// ---------- images ----------
export const createImageSchema = z
  .object({
    image_url: imageUrl,
    is_primary: z.boolean().default(false),
  })
  .strict();

// ---------- banners ----------
export const createBannerSchema = z
  .object({
    image_url: imageUrl,
    title: z.string().trim().max(60, "title must be at most 60 characters").default(""),
    subtitle: z.string().trim().max(120, "text must be at most 120 characters").default(""),
  })
  .strict();

export const updateBannerSchema = nonEmpty(
  z
    .object({
      image_url: imageUrl,
      title: z.string().trim().max(60, "title must be at most 60 characters"),
      subtitle: z.string().trim().max(120, "text must be at most 120 characters"),
    })
    .partial()
    .strict(),
  "Provide at least one field to update",
);

// ---------- cart ----------
export const cartItemSchema = z
  .object({
    variant_id: positiveInt("variant_id"),
    quantity: z
      .number({ error: "quantity must be a number" })
      .int("quantity must be a whole number")
      .min(1, "quantity must be at least 1")
      .max(99, "quantity must be at most 99"),
  })
  .strict();

// ---------- orders & payments ----------
export const createPaymentSchema = z
  .object({
    payment_method: z
      .string({ error: "payment_method must be a string" })
      .trim()
      .regex(/^[a-z0-9_-]{1,50}$/i, "payment_method may only contain letters, numbers, - and _"),
  })
  .strict();

export const adminOrderListQuerySchema = paginationSchema.extend({
  status: z
    .enum(["pending", "paid", "processing", "shipped", "delivered", "completed", "cancelled", "refunded"])
    .optional(),
});

// "paid" and "refunded" are set through payments so money and order never disagree.
export const adminOrderStatusSchema = z
  .object({ status: z.enum(["processing", "shipped", "delivered", "completed", "cancelled"]) })
  .strict();

export const adminDeliverySchema = z
  .object({
    company: text("company", 50),
    tracking_code: z.string().trim().max(100, "tracking_code is too long").default(""),
    tracking_url: z
      .string()
      .trim()
      .max(2048, "The tracking link is too long")
      .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), "The tracking link must start with https://")
      .default(""),
  })
  .strict()
  .refine((v) => v.tracking_code || v.tracking_url, { message: "Add a tracking link or code" });

export const adminPaymentStatusSchema = z
  .object({ status: z.enum(["completed", "failed", "refunded"]) })
  .strict();
