import { supabase } from "../config/supabase.js";
import { OrderService } from "./order.service.js";

// Orders whose money has been received.
const SOLD = ["paid", "processing", "shipped", "delivered", "completed"];
export const LOW_STOCK = 3;
const PAGE = 1000; // Supabase returns at most 1000 rows per request

async function orderTotals() {
  const since = Date.now() - 30 * 86_400_000;
  // Summed in cents so decimals don't drift.
  let sales = 0;
  let recentSales = 0;
  let orders = 0;
  let pending = 0;
  let toShip = 0;

  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("orders")
      .select("status, total_amount, created_at")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;

    for (const o of data) {
      orders++;
      if (o.status === "pending") pending++;
      if (o.status === "paid" || o.status === "processing") toShip++;
      if (SOLD.includes(o.status)) {
        const cents = Math.round(Number(o.total_amount) * 100);
        sales += cents;
        if (Date.parse(o.created_at) >= since) recentSales += cents;
      }
    }
    if (data.length < PAGE) break;
  }
  return { sales: sales / 100, sales_30_days: recentSales / 100, orders, pending, to_ship: toShip };
}

export class DashboardService {
  static async get() {
    const [totals, products, low, recent] = await Promise.all([
      orderTotals(),
      supabase.from("products").select("id", { count: "exact", head: true }),
      supabase
        .from("product_variants")
        .select("id, size, color, stock_quantity, products!inner ( id, name, is_active )", { count: "exact" })
        .eq("products.is_active", true)
        .lte("stock_quantity", LOW_STOCK)
        .order("stock_quantity")
        .order("id")
        .limit(10),
      OrderService.listAll(5, 0),
    ]);
    if (products.error) throw products.error;
    if (low.error) throw low.error;

    return {
      ...totals,
      products: products.count ?? 0,
      low_stock_count: low.count ?? 0,
      low_stock: low.data,
      recent_orders: recent.items,
    };
  }
}
