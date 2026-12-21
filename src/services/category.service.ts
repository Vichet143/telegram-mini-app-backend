import { supabase } from "../config/supabase.js";
import { Category, CategoryDTO } from "../types/categories.types.js";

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
