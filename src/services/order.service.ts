import { supabase } from "../config/supabase.js";
import { ApiError } from "../utils/ApiError.js";

const ORDER_DETAIL = `*,
  order_items ( id, variant_id, quantity, unit_price,
    product_variants ( sku, size, color, products ( id, name ) ) ),
  payments ( id, amount, payment_method, status, created_at )`;

// Which status changes an admin may make directly. "paid" and "refunded" are
// driven by payments (set_payment_status); "cancelled" goes through cancel_order.
const ADMIN_TRANSITIONS: Record<string, string[]> = {
  pending: ["cancelled"],
  paid: ["processing"],
  processing: ["shipped"],
  shipped: ["delivered"],
  delivered: ["completed"],
};

export class OrderService {
  // ---------- customer ----------
  static async create(userId: number) {
    const { data: orderId, error } = await supabase.rpc("create_order_from_cart", {
      p_user_id: userId,
    });
    if (error) throw error;
    return OrderService.getForUser(userId, String(orderId));
  }

  static async listForUser(userId: number, limit: number, offset: number) {
    const { data, error, count } = await supabase
      .from("orders")
      .select("*, order_items ( id, variant_id, quantity, unit_price )", { count: "exact" })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data, total: count ?? 0 };
  }

  /** Filtering by user_id means a customer can never read someone else's order. */
  static async getForUser(userId: number, orderId: string) {
    const { data, error } = await supabase
      .from("orders")
      .select(ORDER_DETAIL)
      .eq("id", orderId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError(404, "Order not found");
    return data;
  }

  static async cancelForUser(userId: number, orderId: string) {
    const { error } = await supabase.rpc("cancel_order", {
      p_order_id: orderId,
      p_user_id: userId,
    });
    if (error) throw error;
    return OrderService.getForUser(userId, orderId);
  }

  /** The amount always comes from the order, never from the client. */
  static async createPayment(userId: number, orderId: string, paymentMethod: string) {
    const order = await OrderService.getForUser(userId, orderId);
    if (order.status !== "pending") {
      throw new ApiError(409, "Order is not awaiting payment");
    }

    const { data, error } = await supabase
      .from("payments")
      .insert({
        order_id: order.id,
        amount: order.total_amount,
        payment_method: paymentMethod,
        status: "pending",
      })
      .select()
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new ApiError(409, "A payment is already in progress for this order");
      }
      throw error;
    }
    return data;
  }

  /** The customer has the parcel: the order is delivered and complete. */
  static async confirmReceived(userId: number, orderId: string) {
    const order = await OrderService.getForUser(userId, orderId);
    if (order.status === "completed") return order;
    if (order.status !== "shipped" && order.status !== "delivered") {
      throw new ApiError(409, "This order has not been shipped yet");
    }

    // One step at a time, so both times are recorded.
    let current: string = order.status;
    for (const next of current === "shipped" ? ["delivered", "completed"] : ["completed"]) {
      const { data, error } = await supabase
        .from("orders")
        .update({ status: next })
        .eq("id", orderId)
        .eq("user_id", userId)
        .eq("status", current)
        .select("id")
        .maybeSingle();
      // "completed" is only allowed after migration 006.
      if (error?.code === "23514") throw new ApiError(503, "Order completion is not set up in the database yet (run migration 006).");
      if (error) throw error;
      if (!data) throw new ApiError(409, "Order was changed, please refresh");
      current = next;
    }
    return OrderService.getForUser(userId, orderId);
  }

  // ---------- admin ----------
  static async listAll(limit: number, offset: number, status?: string) {
    let query = supabase
      .from("orders")
      .select("*, users ( id, telegram_id, first_name, username )", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + limit - 1);
    if (status) query = query.eq("status", status);

    const { data, error, count } = await query;
    if (error) throw error;
    return { items: data, total: count ?? 0 };
  }

  static async getAny(orderId: string) {
    const { data, error } = await supabase
      .from("orders")
      .select(`${ORDER_DETAIL}, users ( id, telegram_id, first_name, username )`)
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError(404, "Order not found");
    return data;
  }

  /**
   * The shop accepts a pending order, which marks it paid. Uses the customer's
   * waiting payment, or records one when they have not chosen a method.
   */
  static async adminAccept(orderId: string) {
    const order = await OrderService.getAny(orderId);
    if (order.status !== "pending") throw new ApiError(409, `Order is already ${order.status}`);

    let paymentId = (order.payments as { id: number; status: string }[]).find((p) => p.status === "pending")?.id;
    if (!paymentId) {
      const { data, error } = await supabase
        .from("payments")
        .insert({ order_id: order.id, amount: order.total_amount, payment_method: "confirmed_by_shop", status: "pending" })
        .select("id")
        .single();
      if (error) throw error;
      paymentId = data.id as number;
    }
    return OrderService.adminSetPaymentStatus(String(paymentId), "completed");
  }

  /** Saves who is delivering the order and marks it shipped. Also used to correct the details. */
  static async adminSetDelivery(orderId: string, input: { company: string; tracking_code: string; tracking_url: string }) {
    const order = await OrderService.getAny(orderId);
    if (!["paid", "processing", "shipped"].includes(order.status)) {
      throw new ApiError(409, "Only accepted orders can be sent with a courier");
    }
    const { data, error } = await supabase
      .from("orders")
      .update({
        status: "shipped",
        delivery_company: input.company,
        tracking_code: input.tracking_code || null,
        tracking_url: input.tracking_url || null,
      })
      .eq("id", orderId)
      .eq("status", order.status)
      .select("id")
      .maybeSingle();
    // The delivery columns come from migration 005.
    if (error && (error.code === "PGRST204" || error.code === "42703")) {
      throw new ApiError(503, "Delivery tracking is not set up in the database yet (run migration 005).");
    }
    if (error) throw error;
    if (!data) throw new ApiError(409, "Order was changed by someone else, try again");
    return OrderService.getAny(orderId);
  }

  static async adminSetStatus(orderId: string, status: string) {
    const order = await OrderService.getAny(orderId);

    if (!ADMIN_TRANSITIONS[order.status]?.includes(status)) {
      throw new ApiError(409, "That status change is not allowed");
    }

    if (status === "cancelled") {
      const { error } = await supabase.rpc("cancel_order", { p_order_id: orderId });
      if (error) throw error;
    } else {
      // Only apply if nobody changed the status in the meantime.
      const { data, error } = await supabase
        .from("orders")
        .update({ status })
        .eq("id", orderId)
        .eq("status", order.status)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new ApiError(409, "Order was changed by someone else, try again");
    }
    return OrderService.getAny(orderId);
  }

  static async adminSetPaymentStatus(paymentId: string, status: string) {
    const { data: orderRef, error: refError } = await supabase
      .from("payments")
      .select("order_id")
      .eq("id", paymentId)
      .maybeSingle();
    if (refError) throw refError;
    if (!orderRef) throw new ApiError(404, "Payment not found");

    const { error } = await supabase.rpc("set_payment_status", {
      p_payment_id: paymentId,
      p_status: status,
    });
    if (error) throw error;
    return OrderService.getAny(String(orderRef.order_id));
  }
}
