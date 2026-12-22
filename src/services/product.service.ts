import { supabase } from "../config/supabase.js";
import { ApiError } from "../utils/ApiError.js";
import { UploadService } from "./upload.service.js";

export interface ListOptions {
  limit: number;
  offset: number;
  category_id?: number;
  includeInactive: boolean;
}

export class ProductService {
  static async list({ limit, offset, category_id, includeInactive }: ListOptions) {
    let query = supabase
      .from("products")
      .select("*, product_images(id, image_url, is_primary)", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + limit - 1);

    if (!includeInactive) query = query.eq("is_active", true);
    if (category_id) query = query.eq("category_id", category_id);

    const { data, error, count } = await query;
    if (error) throw error;
    return { items: data, total: count ?? 0 };
  }

  static async getById(id: string, includeInactive: boolean) {
    let query = supabase
      .from("products")
      .select("*, product_images(id, image_url, is_primary), product_variants(*)")
      .eq("id", id);
    if (!includeInactive) query = query.eq("is_active", true);

    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError(404, "Product not found");
    return data;
  }

  static async create(input: Record<string, unknown>) {
    const { data, error } = await supabase.from("products").insert(input).select().single();
    if (error) throw error;
    return data;
  }

  static async update(id: string, updates: Record<string, unknown>) {
    const { data, error } = await supabase
      .from("products")
      .update(updates)
      .eq("id", id)
      .select()
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError(404, "Product not found");
    return data;
  }

  /** Removes a product with its variants, photos and cart entries. Ordered products are kept. */
  static async delete(id: string) {
    // Read the photo links first: the rows disappear together with the product.
    const images = await supabase.from("product_images").select("image_url").eq("product_id", id);
    if (images.error) throw images.error;

    const { data, error } = await supabase.from("products").delete().eq("id", id).select("id").maybeSingle();
    // Order history points at the variants (23001 = restrict, 23503 = foreign key).
    if (error && (error.code === "23503" || error.code === "23001")) {
      throw new ApiError(409, "This product is in past orders, so it can't be deleted. Turn off \"Visible in shop\" to hide it.");
    }
    if (error) throw error;
    if (!data) throw new ApiError(404, "Product not found");
    await Promise.all(images.data.map((i) => UploadService.removeByUrl(i.image_url)));
  }

  // ---------- variants ----------
  static async createVariant(productId: string, input: Record<string, unknown>) {
    const { data, error } = await supabase
      .from("product_variants")
      .insert({ ...input, product_id: productId })
      .select()
      .single();
    if (error) throw error; // 23503 => product does not exist
    return data;
  }

  static async updateVariant(id: string, updates: Record<string, unknown>) {
    const { data, error } = await supabase
      .from("product_variants")
      .update(updates)
      .eq("id", id)
      .select()
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError(404, "Variant not found");
    return data;
  }

  /** Removes one size/color (and it from carts). Ordered ones are kept. */
  static async deleteVariant(id: string) {
    const { data, error } = await supabase.from("product_variants").delete().eq("id", id).select("id").maybeSingle();
    // 23001 = restrict, 23503 = foreign key: order history points at this row.
    if (error && (error.code === "23503" || error.code === "23001")) {
      throw new ApiError(409, "This size and color is in past orders, so it can't be deleted. Set its stock to 0 instead.");
    }
    if (error) throw error;
    if (!data) throw new ApiError(404, "Variant not found");
  }

  // ---------- images ----------
  static async createImage(productId: string, input: { image_url: string; is_primary: boolean }) {
    const { data, error } = await supabase
      .from("product_images")
      .insert({ product_id: productId, image_url: input.image_url, is_primary: false })
      .select()
      .single();
    if (error) throw error;

    if (input.is_primary) {
      await ProductService.setPrimaryImage(String(data.id));
      return { ...data, is_primary: true };
    }
    return data;
  }

  static async setPrimaryImage(imageId: string) {
    const { error } = await supabase.rpc("set_primary_image", { p_image_id: imageId });
    if (error) throw error;
  }

  static async deleteImage(id: string) {
    const { data, error } = await supabase
      .from("product_images")
      .delete()
      .eq("id", id)
      .select("image_url")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError(404, "Image not found");
    await UploadService.removeByUrl(data.image_url);
  }
}
