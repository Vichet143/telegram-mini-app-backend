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
