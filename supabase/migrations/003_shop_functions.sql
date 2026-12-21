-- Atomic shop operations. Requires 001 and 002.
-- Run this yourself in the Supabase SQL editor (or via the Supabase CLI).
--
-- Why functions: placing an order must (1) read real prices, (2) check stock,
-- (3) take stock, (4) write the order and (5) empty the cart as ONE transaction.
-- Doing this from the API in separate calls allows overselling under load and
-- lets a client influence the total.
--
-- Errors are raised as short codes (cart_empty, insufficient_stock, ...) which
-- the API maps to HTTP statuses.

-- One open payment attempt per order at a time.
create unique index if not exists payments_one_pending_per_order_idx
  on public.payments (order_id) where status = 'pending';

-- ---------------------------------------------------------------------------
-- create_order_from_cart(user) -> order id
-- ---------------------------------------------------------------------------
create or replace function public.create_order_from_cart(p_user_id bigint)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order_id bigint;
  v_total    numeric(12,2);
begin
  -- Lock the variants being bought (stable order => no deadlocks between buyers).
  perform 1
    from public.product_variants v
   where v.id in (select c.variant_id from public.cart_items c where c.user_id = p_user_id)
   order by v.id
     for update;

  if not exists (select 1 from public.cart_items where user_id = p_user_id) then
    raise exception 'cart_empty';
  end if;

  if exists (
    select 1
      from public.cart_items c
      join public.product_variants v on v.id = c.variant_id
      join public.products p         on p.id = v.product_id
     where c.user_id = p_user_id and not p.is_active
  ) then
    raise exception 'item_unavailable';
  end if;

  if exists (
    select 1
      from public.cart_items c
      join public.product_variants v on v.id = c.variant_id
     where c.user_id = p_user_id and c.quantity > v.stock_quantity
  ) then
    raise exception 'insufficient_stock';
  end if;

  select sum(c.quantity * p.price)
    into v_total
    from public.cart_items c
    join public.product_variants v on v.id = c.variant_id
    join public.products p         on p.id = v.product_id
   where c.user_id = p_user_id;

  insert into public.orders (user_id, total_amount)
  values (p_user_id, v_total)
  returning id into v_order_id;

  insert into public.order_items (order_id, variant_id, quantity, unit_price)
  select v_order_id, c.variant_id, c.quantity, p.price
    from public.cart_items c
    join public.product_variants v on v.id = c.variant_id
    join public.products p         on p.id = v.product_id
   where c.user_id = p_user_id;

  update public.product_variants v
     set stock_quantity = v.stock_quantity - c.quantity
    from public.cart_items c
   where c.variant_id = v.id and c.user_id = p_user_id;

  delete from public.cart_items where user_id = p_user_id;

  return v_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- cancel_order(order, user or null) : pending orders only, puts stock back.
-- Pass p_user_id to make sure a customer can only cancel their own order.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_order(p_order_id bigint, p_user_id bigint default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
begin
  select o.status
    into v_status
    from public.orders o
   where o.id = p_order_id
     and (p_user_id is null or o.user_id = p_user_id)
     for update;

  if not found then
    raise exception 'order_not_found';
  end if;

  if v_status <> 'pending' then
    raise exception 'order_not_cancellable';
  end if;

  update public.product_variants v
     set stock_quantity = v.stock_quantity + i.qty
    from (
      select variant_id, sum(quantity)::int as qty
        from public.order_items
       where order_id = p_order_id
       group by variant_id
    ) i
   where v.id = i.variant_id;

  update public.orders   set status = 'cancelled' where id = p_order_id;
  update public.payments set status = 'failed'
   where order_id = p_order_id and status = 'pending';
end;
$$;

-- ---------------------------------------------------------------------------
-- set_payment_status(payment, new status) : keeps payment and order in sync.
--   pending   -> completed | failed
--   completed -> refunded
-- completed marks the order paid (only if the order is still pending and the
-- amount matches the order total); refunded marks the order refunded.
-- ---------------------------------------------------------------------------
create or replace function public.set_payment_status(p_payment_id bigint, p_status text)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order_id bigint;
  v_payment  public.payments%rowtype;
  v_order    public.orders%rowtype;
begin
  select order_id into v_order_id from public.payments where id = p_payment_id;
  if not found then
    raise exception 'payment_not_found';
  end if;

  -- Lock order first, then payment (same order as cancel_order => no deadlock).
  select * into v_order   from public.orders   where id = v_order_id   for update;
  select * into v_payment from public.payments where id = p_payment_id for update;

  if not (
    (v_payment.status = 'pending'   and p_status in ('completed', 'failed')) or
    (v_payment.status = 'completed' and p_status = 'refunded')
  ) then
    raise exception 'invalid_transition';
  end if;

  if p_status = 'completed' then
    if v_order.status <> 'pending' then
      raise exception 'order_not_payable';
    end if;
    if v_payment.amount <> v_order.total_amount then
      raise exception 'amount_mismatch';
    end if;
    update public.orders set status = 'paid' where id = v_order.id;
  elsif p_status = 'refunded' then
    update public.orders set status = 'refunded' where id = v_order.id;
  end if;

  update public.payments set status = p_status where id = p_payment_id;
  return p_payment_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- set_primary_image(image) : atomically moves the "primary" flag.
-- ---------------------------------------------------------------------------
create or replace function public.set_primary_image(p_image_id bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_product_id bigint;
begin
  select product_id into v_product_id from public.product_images where id = p_image_id;
  if not found then
    raise exception 'image_not_found';
  end if;

  perform 1 from public.products where id = v_product_id for update;

  update public.product_images
     set is_primary = false
   where product_id = v_product_id and is_primary and id <> p_image_id;

  update public.product_images set is_primary = true where id = p_image_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Security: functions are callable by PUBLIC by default, and Supabase exposes
-- public-schema functions over the REST API. Lock them to the backend only.
-- ---------------------------------------------------------------------------
revoke all on function public.create_order_from_cart(bigint)   from public, anon, authenticated;
revoke all on function public.cancel_order(bigint, bigint)     from public, anon, authenticated;
revoke all on function public.set_payment_status(bigint, text) from public, anon, authenticated;
revoke all on function public.set_primary_image(bigint)        from public, anon, authenticated;

grant execute on function public.create_order_from_cart(bigint)   to service_role;
grant execute on function public.cancel_order(bigint, bigint)     to service_role;
grant execute on function public.set_payment_status(bigint, text) to service_role;
grant execute on function public.set_primary_image(bigint)        to service_role;
