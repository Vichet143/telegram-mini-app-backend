import { supabase } from "../config/supabase.js";
import { ApiError } from "../utils/ApiError.js";

export class CartService {
  static async get(userId: number) {
    const { data, error } = await supabase
      .from("cart_items")
      .select(
        `id, variant_id, quantity,
         product_variants (
           id, size, color, sku, stock_quantity,
           products ( id, name, price, is_active, product_images ( image_url, is_primary ) )
         )`,
      )
      .eq("user_id", userId)
      .order("id", { ascending: true });
    if (error) throw error;

    // Row-by-row total from live prices (display only; the order total is recomputed in SQL).
    const items = (data ?? []).map((row: any) => {
      const price = Number(row.product_variants?.products?.price ?? 0);
      return { ...row, line_total: Math.round(price * row.quantity * 100) / 100 };
    });
    const total = Math.round(items.reduce((sum, i) => sum + i.line_total * 100, 0)) / 100;
    return { items, total };
  }

  static async setItem(userId: number, variantId: number, quantity: number) {
    const { data: variant, error } = await supabase
      .from("product_variants")
      .select("id, stock_quantity, products ( is_active )")
      .eq("id", variantId)
      .maybeSingle();
    if (error) throw error;

    const product = variant?.products as unknown as { is_active: boolean } | null;
    if (!variant || !product?.is_active) throw new ApiError(404, "Item not available");
    if (quantity > variant.stock_quantity) throw new ApiError(409, "Not enough stock");

    const { data, error: upsertError } = await supabase
      .from("cart_items")
      .upsert(
        { user_id: userId, variant_id: variantId, quantity },
        { onConflict: "user_id,variant_id" },
      )
      .select("id, variant_id, quantity")
      .single();
    if (upsertError) throw upsertError;
    return data;
  }

  static async removeItem(userId: number, variantId: string) {
    const { data, error } = await supabase
      .from("cart_items")
      .delete()
      .eq("user_id", userId)
      .eq("variant_id", variantId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError(404, "Item not in cart");
  }

  static async clear(userId: number) {
    const { error } = await supabase.from("cart_items").delete().eq("user_id", userId);
    if (error) throw error;
  }
}
