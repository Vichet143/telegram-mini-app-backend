import { supabase } from "../config/supabase.js";
import { Category, CategoryDTO } from "../types/categories.types.js";
import { ApiError } from "../utils/ApiError.js";
import { UploadService } from "./upload.service.js";

export class CategoryService {
  static async create(category: CategoryDTO): Promise<Category> {
    const { data, error } = await supabase
      .from("categories")
      .insert(category)
      .select()
      .single();

    if (error) {
      throw error;
    }

    return data as Category;
  }

  static async getAll(): Promise<Category[]> {
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      throw error;
    }

    return data as Category[];
  }

  static async getById(id: string): Promise<Category | null> {
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return data as Category | null;
  }

  /** Only empty categories can be removed; the database refuses otherwise. */
  static async delete(id: string) {
    const { data, error } = await supabase
      .from("categories")
      .delete()
      .eq("id", id)
      .select("image_url")
      .maybeSingle();

    if (error && (error.code === "23503" || error.code === "23001")) {
      throw new ApiError(409, "This category still has products. Delete them or move them to another category first.");
    }
    if (error) throw error;
    if (!data) throw new ApiError(404, "Category not found");
    await UploadService.removeByUrl(data.image_url);
  }

  static async updateById(
    id: string,
    updates: Partial<CategoryDTO>,
  ): Promise<Category | null> {
    const { data, error } = await supabase
      .from("categories")
      .update(updates)
      .eq("id", id)
      .select()
      .maybeSingle();

    if (error) {
      throw error;
    }

    return data as Category | null;
  }
}
